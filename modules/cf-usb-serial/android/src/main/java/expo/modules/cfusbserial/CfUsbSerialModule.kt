package expo.modules.cfusbserial

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import androidx.core.content.IntentCompat
import com.hoho.android.usbserial.driver.CdcAcmSerialDriver
import com.hoho.android.usbserial.driver.Ch34xSerialDriver
import com.hoho.android.usbserial.driver.CommonUsbSerialPort
import com.hoho.android.usbserial.driver.Cp21xxSerialDriver
import com.hoho.android.usbserial.driver.FtdiSerialDriver
import com.hoho.android.usbserial.driver.SerialTimeoutException
import com.hoho.android.usbserial.driver.UsbSerialDriver
import com.hoho.android.usbserial.driver.UsbSerialPort
import com.hoho.android.usbserial.driver.UsbSerialProber
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/** USB-to-serial chips on ESP32 boards (src/core/bus-display/serial.ts ESP_USB_FILTERS): CP210x, CH34x, FTDI, Espressif. */
private val ESP_VENDOR_IDS = setOf(0x10C4, 0x1A86, 0x0403, 0x303A)
private const val CLOSED = "CLOSED"
private const val CLOSED_MESSAGE = "The board is not connected."
private const val PERMISSION_TIMEOUT_MS = 120_000L
private const val MAX_READ_BYTES = 64 * 1024

/**
 * USB serial ports for the door display setup (CampusFleet Staff app, Android only), on usb-serial-for-android.
 * JavaScript sees numbered handles; src/features/engineer/bus-display/usb-port.ts turns one into the Web Serial
 * shaped port that esptool-js and the setup flow use. Opening a port does not touch DTR or RTS (that would reset
 * the board). USB work runs on background threads, never on the main or JavaScript thread.
 */
class CfUsbSerialModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "No React context" }
  private val usbManager: UsbManager
    get() = context.getSystemService(Context.USB_SERVICE) as UsbManager

  private val sessions = ConcurrentHashMap<Int, SerialSession>()
  private val nextHandle = AtomicInteger(1)
  /** Opening ports, listing devices and waiting for incoming bytes. */
  private val io: ExecutorService = Executors.newCachedThreadPool { r -> Thread(r, "CfUsbSerial-io").apply { isDaemon = true } }
  private val main = Handler(Looper.getMainLooper())
  private var usbEvents: BroadcastReceiver? = null

  override fun definition() = ModuleDefinition {
    Name("CfUsbSerial")
    Events("onAttached", "onDetached")

    OnCreate {
      try {
        registerUsbEvents()
      } catch (_: Throwable) {
        // No context yet: registered on the first open().
      }
    }

    OnDestroy {
      usbEvents?.let { r ->
        try {
          context.unregisterReceiver(r)
        } catch (_: Throwable) {
          // Not registered.
        }
      }
      usbEvents = null
      val open = sessions.values.toList()
      sessions.clear()
      for (s in open) runIo { s.close() }
      io.shutdown()
    }

    /** ESP32 USB boards plugged in now: [{ deviceId, vendorId, productId, name, hasPermission }]. */
    AsyncFunction("listDevices") { promise: Promise ->
      runIo(promise) {
        promise.resolve(espDevices().map { deviceInfo(it, withPermission = true) })
      }
    }

    /** Shows Android's "Allow CampusFleet to access this USB device?" dialog; true when allowed. */
    AsyncFunction("requestPermission") { deviceId: Int, promise: Promise ->
      val device = findDevice(deviceId)
      if (device == null) {
        promise.reject("NOT_FOUND", CLOSED_MESSAGE, null)
      } else if (usbManager.hasPermission(device)) {
        promise.resolve(true)
      } else {
        main.post { askPermission(device, promise) }
      }
      Unit
    }

    /** Opens the board's serial port at 8N1 and starts reading. Resolves with a handle for the other calls. */
    AsyncFunction("open") { deviceId: Int, baudRate: Int, promise: Promise ->
      runIo(promise) { openPort(deviceId, baudRate, promise) }
    }

    AsyncFunction("setBaudRate") { handle: Int, baudRate: Int, promise: Promise ->
      onPort(handle, promise) { s -> s.setBaudRate(baudRate) }
    }

    /** null leaves a line as it is. */
    AsyncFunction("setSignals") { handle: Int, dtr: Boolean?, rts: Boolean?, promise: Promise ->
      onPort(handle, promise) { s -> s.setSignals(dtr, rts) }
    }

    /** Base64 bytes, written in chunks with a timeout. */
    AsyncFunction("write") { handle: Int, data: String, promise: Promise ->
      onPort(handle, promise) { s ->
        val bytes = try {
          Base64.decode(data, Base64.DEFAULT)
        } catch (_: IllegalArgumentException) {
          throw BadDataException()
        }
        s.write(bytes)
      }
    }

    /** Up to maxBytes received bytes as base64; "" when nothing came within timeoutMs. Rejects with CLOSED. */
    AsyncFunction("read") { handle: Int, maxBytes: Int, timeoutMs: Int, promise: Promise ->
      val s = sessions[handle]
      if (s == null) {
        promise.reject(CLOSED, CLOSED_MESSAGE, null)
      } else {
        runIo(promise) {
          val bytes = s.take(maxBytes.coerceIn(1, MAX_READ_BYTES), timeoutMs.toLong())
          if (bytes == null) {
            promise.reject(CLOSED, CLOSED_MESSAGE, null)
          } else {
            promise.resolve(if (bytes.isEmpty()) "" else Base64.encodeToString(bytes, Base64.NO_WRAP))
          }
        }
      }
    }

    /** Closing a handle that is already closed (or unplugged) is not an error. */
    AsyncFunction("close") { handle: Int, promise: Promise ->
      val s = sessions.remove(handle)
      if (s == null) {
        promise.resolve()
      } else {
        runIo(promise) {
          s.close()
          promise.resolve()
        }
      }
    }
  }

  // ─── Devices ───────────────────────────────────────────────────────────────

  private fun espDevices(): List<UsbDevice> = usbManager.deviceList.values.filter { it.vendorId in ESP_VENDOR_IDS }

  private fun findDevice(deviceId: Int): UsbDevice? = espDevices().firstOrNull { it.deviceId == deviceId }

  private fun deviceInfo(d: UsbDevice, withPermission: Boolean): Map<String, Any?> {
    val name = try {
      d.productName?.trim()?.takeIf { it.isNotEmpty() } ?: d.manufacturerName?.trim() ?: ""
    } catch (_: Throwable) {
      ""
    }
    val info = mutableMapOf<String, Any?>("deviceId" to d.deviceId, "vendorId" to d.vendorId, "productId" to d.productId, "name" to name)
    if (withPermission) info["hasPermission"] = usbManager.hasPermission(d)
    return info
  }

  /** The library's driver for the chip; boards with an unknown product id get the driver of their chip family. */
  private fun probe(device: UsbDevice): UsbSerialDriver? {
    val known = try {
      UsbSerialProber.getDefaultProber().probeDevice(device)
    } catch (_: Throwable) {
      null
    }
    return known ?: when (device.vendorId) {
      0x10C4 -> Cp21xxSerialDriver(device)
      0x1A86 -> Ch34xSerialDriver(device)
      0x0403 -> FtdiSerialDriver(device)
      0x303A -> CdcAcmSerialDriver(device)
      else -> null
    }
  }

  private fun openPort(deviceId: Int, baudRate: Int, promise: Promise) {
    registerUsbEvents()
    val device = findDevice(deviceId) ?: return promise.reject("NOT_FOUND", CLOSED_MESSAGE, null)
    if (!usbManager.hasPermission(device)) return promise.reject("NO_PERMISSION", "CampusFleet is not allowed to use this board yet.", null)
    val driver = probe(device) ?: return promise.reject("UNSUPPORTED", "This USB device is not a serial board.", null)
    val port: UsbSerialPort = driver.ports.firstOrNull() ?: return promise.reject("UNSUPPORTED", "This USB device has no serial port.", null)
    val connection = usbManager.openDevice(device) ?: return promise.reject("OPEN_FAILED", "Could not open the board's USB port.", null)
    try {
      port.open(connection)
      // 8N1. DTR and RTS are not changed here: on ESP32 boards they drive EN and GPIO 0 (reset and boot mode).
      port.setParameters(baudRate, 8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE)
    } catch (e: Throwable) {
      try {
        port.close()
      } catch (_: Throwable) {
        // open() already closed it.
      }
      try {
        connection.close()
      } catch (_: Throwable) {
        // Already closed.
      }
      return promise.reject("OPEN_FAILED", "Could not open the board's USB port. ${e.message ?: ""}".trim(), e)
    }
    (port as? CommonUsbSerialPort)?.setWriteBufferSize(SerialSession.WRITE_CHUNK)
    val handle = nextHandle.getAndIncrement()
    val session = SerialSession(handle, deviceId, port, baudRate)
    sessions[handle] = session
    session.start()
    promise.resolve(handle)
  }

  // ─── Calls on an open port ─────────────────────────────────────────────────

  /** Runs [block] on the port's own thread, in order; settles [promise] with null or the error. */
  private fun onPort(handle: Int, promise: Promise, block: (SerialSession) -> Unit) {
    val s = sessions[handle] ?: return promise.reject(CLOSED, CLOSED_MESSAGE, null)
    try {
      s.enqueue {
        try {
          block(s)
          promise.resolve()
        } catch (e: Throwable) {
          rejectIo(promise, s, e)
        }
      }
    } catch (e: Throwable) {
      rejectIo(promise, s, e)
    }
  }

  private fun rejectIo(promise: Promise, s: SerialSession, e: Throwable) {
    when {
      e is BadDataException -> promise.reject("BAD_DATA", "The data to send is not valid base64.", e)
      s.closed || e is PortClosedException -> promise.reject(CLOSED, CLOSED_MESSAGE, e)
      e is SerialTimeoutException -> promise.reject("TIMEOUT", "The board did not take the data in time.", e)
      e is UnsupportedOperationException -> promise.reject("UNSUPPORTED", e.message ?: "This board does not support that setting.", e)
      else -> promise.reject("IO_ERROR", e.message ?: "USB error.", e)
    }
  }

  private fun runIo(promise: Promise? = null, block: () -> Unit) {
    try {
      io.execute {
        try {
          block()
        } catch (e: Throwable) {
          promise?.reject("IO_ERROR", e.message ?: "USB error.", e)
        }
      }
    } catch (e: RejectedExecutionException) {
      promise?.reject(CLOSED, CLOSED_MESSAGE, e)
    }
  }

  // ─── Permission ────────────────────────────────────────────────────────────

  /** On the main thread. The broadcast's own "granted" extra is not trusted: the result is UsbManager.hasPermission. */
  private fun askPermission(device: UsbDevice, promise: Promise) {
    val ctx = try {
      context
    } catch (e: Throwable) {
      return promise.reject("NO_CONTEXT", "The app is not ready. Try again.", e)
    }
    val action = "${ctx.packageName}.CF_USB_PERMISSION"
    val settled = AtomicBoolean(false)
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) {
        if (intent.action != action) return
        val from = IntentCompat.getParcelableExtra(intent, UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
        if (from != null && from.deviceId != device.deviceId) return
        finishPermission(ctx, this, settled, promise, device)
      }
    }
    registerNotExported(ctx, receiver, IntentFilter(action))
    // FLAG_MUTABLE (Android 12+): the system adds EXTRA_DEVICE and EXTRA_PERMISSION_GRANTED to this intent.
    // The intent names this app's package, so it is not an implicit intent (required for mutable ones on Android 14+).
    val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
    val intent = Intent(action).setPackage(ctx.packageName)
    try {
      val pending = PendingIntent.getBroadcast(ctx, device.deviceId, intent, flags)
      usbManager.requestPermission(device, pending)
    } catch (e: Throwable) {
      if (settled.compareAndSet(false, true)) {
        unregister(ctx, receiver)
        promise.reject("PERMISSION_FAILED", e.message ?: "Could not ask for USB permission.", e)
      }
      return
    }
    // The dialog can stay open while the app is in the background: do not keep the receiver forever.
    main.postDelayed({ finishPermission(ctx, receiver, settled, promise, device) }, PERMISSION_TIMEOUT_MS)
  }

  private fun finishPermission(ctx: Context, receiver: BroadcastReceiver, settled: AtomicBoolean, promise: Promise, device: UsbDevice) {
    if (!settled.compareAndSet(false, true)) return
    unregister(ctx, receiver)
    promise.resolve(usbManager.hasPermission(device))
  }

  // ─── Attach / detach ───────────────────────────────────────────────────────

  @Synchronized
  private fun registerUsbEvents() {
    if (usbEvents != null) return
    val ctx = appContext.reactContext ?: return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) {
        val device = IntentCompat.getParcelableExtra(intent, UsbManager.EXTRA_DEVICE, UsbDevice::class.java) ?: return
        when (intent.action) {
          UsbManager.ACTION_USB_DEVICE_ATTACHED ->
            if (device.vendorId in ESP_VENDOR_IDS) sendEvent("onAttached", deviceInfo(device, withPermission = false))
          UsbManager.ACTION_USB_DEVICE_DETACHED -> {
            // Its ports are gone: pending reads reject with CLOSED.
            for (s in sessions.values.filter { it.deviceId == device.deviceId }) {
              sessions.remove(s.handle)
              runIo { s.close() }
            }
            if (device.vendorId in ESP_VENDOR_IDS) sendEvent("onDetached", deviceInfo(device, withPermission = false))
          }
        }
      }
    }
    val filter = IntentFilter().apply {
      addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED)
      addAction(UsbManager.ACTION_USB_DEVICE_DETACHED)
    }
    // System broadcasts also reach a receiver that is not exported.
    registerNotExported(ctx, receiver, filter)
    usbEvents = receiver
  }

  /** RECEIVER_NOT_EXPORTED on Android 13+; older versions have no such flag. */
  @SuppressLint("UnspecifiedRegisterReceiverFlag")
  private fun registerNotExported(ctx: Context, receiver: BroadcastReceiver, filter: IntentFilter) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ctx.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      ctx.registerReceiver(receiver, filter)
    }
  }

  private fun unregister(ctx: Context, receiver: BroadcastReceiver) {
    try {
      ctx.unregisterReceiver(receiver)
    } catch (_: Throwable) {
      // Already unregistered.
    }
  }
}

private class BadDataException : Exception("Not base64.")
