package expo.modules.cfusbserial

import com.hoho.android.usbserial.driver.UsbSerialPort
import java.util.ArrayDeque
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * One open USB serial port. A background thread reads the port all the time and keeps the bytes (up to
 * [MAX_BUFFERED]) until JavaScript asks for them with [take]. Writes and control requests (baud rate, DTR/RTS) run
 * one after another on the port's own thread, in the order JavaScript sent them. Nothing here runs on the main thread.
 */
internal class SerialSession(
  val handle: Int,
  val deviceId: Int,
  private val port: UsbSerialPort,
  baudRate: Int,
) {
  @Volatile
  var baudRate: Int = baudRate
    private set

  @Volatile
  var closed = false
    private set

  private val lock = ReentrantLock()
  private val dataArrived = lock.newCondition()
  private val chunks = ArrayDeque<ByteArray>()
  private var buffered = 0
  private var headOffset = 0

  private val control: ExecutorService = Executors.newSingleThreadExecutor { r ->
    Thread(r, "CfUsbSerial-$handle").apply { isDaemon = true }
  }
  private val reader = Thread({ readLoop() }, "CfUsbSerial-read-$handle").apply { isDaemon = true }

  fun start() {
    reader.start()
  }

  private fun readLoop() {
    val packet = port.readEndpoint?.maxPacketSize ?: 64
    // Several USB packets per request, a multiple of the packet size (FTDI puts a status header in each packet).
    val buffer = ByteArray(maxOf(packet, 64) * READ_PACKETS)
    try {
      while (!closed) {
        // Timeout 0: waits for the next USB transfer (UsbRequest); close() cancels it.
        val n = port.read(buffer, 0)
        if (n > 0) push(buffer.copyOf(n))
      }
    } catch (_: Throwable) {
      // close() was called, or the board was unplugged.
    } finally {
      close()
    }
  }

  private fun push(chunk: ByteArray) {
    lock.withLock {
      chunks.addLast(chunk)
      buffered += chunk.size
      // Nobody is reading: keep the newest bytes only, so memory stays bounded.
      while (buffered > MAX_BUFFERED && chunks.size > 1) {
        val dropped = chunks.removeFirst()
        buffered -= dropped.size - headOffset
        headOffset = 0
      }
      dataArrived.signalAll()
    }
  }

  /**
   * Up to [maxBytes] received bytes. Waits up to [timeoutMs] for the first one and returns an empty array when none
   * came. Returns null once the port is closed and everything received before was taken.
   */
  fun take(maxBytes: Int, timeoutMs: Long): ByteArray? {
    lock.withLock {
      var nanos = TimeUnit.MILLISECONDS.toNanos(maxOf(0L, timeoutMs))
      while (buffered == 0) {
        if (closed) return null
        if (nanos <= 0L) return ByteArray(0)
        nanos = dataArrived.awaitNanos(nanos)
      }
      val out = ByteArray(minOf(maxOf(1, maxBytes), buffered))
      var filled = 0
      while (filled < out.size) {
        val head = chunks.peekFirst() ?: break
        val n = minOf(head.size - headOffset, out.size - filled)
        System.arraycopy(head, headOffset, out, filled, n)
        filled += n
        headOffset += n
        if (headOffset == head.size) {
          chunks.removeFirst()
          headOffset = 0
        }
      }
      buffered -= filled
      return if (filled == out.size) out else out.copyOf(filled)
    }
  }

  /** Runs [task] on the port's thread, after the requests sent before it. Throws [PortClosedException] when closed. */
  fun enqueue(task: Runnable) {
    if (closed) throw PortClosedException()
    try {
      control.execute(task)
    } catch (_: RejectedExecutionException) {
      throw PortClosedException()
    }
  }

  /** In chunks, each with a timeout from the baud rate (twice the time on the wire, plus 2 s). */
  fun write(data: ByteArray) {
    var offset = 0
    while (offset < data.size) {
      if (closed) throw PortClosedException()
      val n = minOf(WRITE_CHUNK, data.size - offset)
      val chunk = if (offset == 0 && n == data.size) data else data.copyOfRange(offset, offset + n)
      port.write(chunk, writeTimeoutMs(n))
      offset += n
    }
  }

  private fun writeTimeoutMs(bytes: Int): Int {
    val wireMs = bytes.toLong() * 10L * 1000L / maxOf(baudRate, 300).toLong()
    return (2_000L + 2L * wireMs).coerceAtMost(60_000L).toInt()
  }

  /** 8 data bits, no parity, 1 stop bit; DTR and RTS are left as they are. */
  fun setBaudRate(baud: Int) {
    if (closed) throw PortClosedException()
    port.setParameters(baud, 8, UsbSerialPort.STOPBITS_1, UsbSerialPort.PARITY_NONE)
    baudRate = baud
  }

  /** DTR first, then RTS (the order esptool's reset sequences use). null = leave that line as it is. */
  fun setSignals(dtr: Boolean?, rts: Boolean?) {
    if (closed) throw PortClosedException()
    if (dtr != null) {
      try {
        port.setDTR(dtr)
      } catch (_: UnsupportedOperationException) {
        // This chip has no DTR line.
      }
    }
    if (rts != null) {
      try {
        port.setRTS(rts)
      } catch (_: UnsupportedOperationException) {
        // This chip has no RTS line.
      }
    }
  }

  /** Stops the reader, wakes every waiting [take] and releases the USB interface. Safe to call more than once. */
  fun close() {
    lock.withLock {
      if (closed) return
      closed = true
      dataArrived.signalAll()
    }
    // Writes already queued still run and fail with PortClosedException, so every promise settles.
    control.shutdown()
    try {
      port.close() // also closes the UsbDeviceConnection
    } catch (_: Throwable) {
      // Already closed, or the board is gone.
    }
  }

  companion object {
    const val READ_PACKETS = 16
    const val WRITE_CHUNK = 4096
    const val MAX_BUFFERED = 512 * 1024
  }
}

internal class PortClosedException : Exception("The board is not connected.")
