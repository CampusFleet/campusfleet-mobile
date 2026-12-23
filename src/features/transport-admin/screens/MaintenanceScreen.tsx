/**
 * Bus repairs (web /transport-admin/maintenance, StaffMaintenanceView): defect tickets with photos taken on
 * the phone, workshop work done with proof photos, filter chips and search. /api/maintenance/requests[/:id],
 * photos POST /api/maintenance/upload (multipart).
 */
import { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Camera, Plus, Wrench, X } from "lucide-react-native";
import { api } from "@/api/client";
import { Alert, Badge, Button, Card, EmptyState, Field, IconButton, Input, QueryState, Screen, Stat } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction, useClientState } from "../api";
import { CameraCapture, type CapturedPhoto } from "../components/CameraCapture";
import { Chips, errorText, KeyValue, OptionPicker, SearchField, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { formatDate, inr } from "../lib/format";

interface Request {
  id: string;
  serialNo: number;
  date: string;
  vehicleNo: string;
  busId: number;
  item: string;
  quantity: number;
  rate: number;
  amount: number;
  defectDescription: string;
  defectImageUrls: string[];
  workDoneDescription: string;
  workDoneImageUrls: string[];
  status: "OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | string;
  requestedByName: string;
  remarks: string;
  createdAt: string;
}
type Filter = "ALL" | "OPEN" | "IN_PROGRESS" | "COMPLETED";
const STATUS: Record<string, { label: string; tone: "red" | "amber" | "green" | "neutral" }> = {
  OPEN: { label: "Open", tone: "red" },
  IN_PROGRESS: { label: "In workshop", tone: "amber" },
  COMPLETED: { label: "Completed", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

async function uploadPhoto(p: CapturedPhoto): Promise<string> {
  const fd = new FormData();
  fd.append("file", { uri: p.uri, name: `photo-${Date.now()}.jpg`, type: "image/jpeg" } as any);
  const r = await api.post<{ url?: string; message?: string }>("/api/maintenance/upload", fd);
  if (!r.url) throw new Error(r.message || "Failed to upload image.");
  return r.url;
}

function Photos({ urls, label, onOpen, onRemove }: { urls: string[]; label: string; onOpen: (u: string) => void; onRemove?: (u: string) => void }) {
  const { colors } = useTheme();
  if (!urls?.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {urls.map((u, i) => (
        <View key={u + i}>
          <Pressable onPress={() => onOpen(u)} accessibilityRole="imagebutton" accessibilityLabel={`${label} ${i + 1}`}>
            <Image source={{ uri: u }} style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: colors.subtle }} />
          </Pressable>
          {onRemove ? (
            <IconButton label={`Remove ${label.toLowerCase()} ${i + 1}`} size={44} icon={<X size={16} color={colors.danger} />} onPress={() => onRemove(u)} style={{ position: "absolute", top: -14, right: -14 }} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function MaintenanceScreen() {
  const { colors } = useTheme();
  const cs = useClientState();
  const q = useQuery({ queryKey: taKeys.maintenance, queryFn: async () => (await api.get<{ requests: Request[] }>("/api/maintenance/requests")).requests || [] });
  const [flash, show] = useFlash();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [s, setS] = useState("");
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [create, setCreate] = useState<null | { busId: string; vehicleNo: string; item: string; quantity: string; rate: string; desc: string; remarks: string; images: string[] }>(null);
  const [work, setWork] = useState<null | { req: Request; desc: string; images: string[] }>(null);
  const [camFor, setCamFor] = useState<"CREATE" | "WORK" | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = useAction((b: Record<string, unknown>) => api.post("/api/maintenance/requests", b), { invalidate: [taKeys.maintenance] });
  const saveWork = useAction((v: { id: string; body: Record<string, unknown> }) => api.patch(`/api/maintenance/requests/${encodeURIComponent(v.id)}`, v.body), { invalidate: [taKeys.maintenance] });
  const list = q.data || [];
  const shown = useMemo(
    () =>
      list.filter(
        (r) => (filter === "ALL" || r.status === filter) && (!s.trim() || `${r.vehicleNo} ${r.item} ${r.defectDescription}`.toLowerCase().includes(s.trim().toLowerCase()))
      ),
    [list, filter, s]
  );
  const paged = usePaged(shown, 30);
  const count = (f: Filter) => list.filter((r) => f === "ALL" || r.status === f).length;
  const onPhoto = async (p: CapturedPhoto) => {
    const target = camFor;
    setCamFor(null);
    setUploading(true);
    try {
      const url = await uploadPhoto(p);
      if (target === "CREATE") setCreate((c) => (c ? { ...c, images: [...c.images, url] } : c));
      if (target === "WORK") setWork((w) => (w ? { ...w, images: [...w.images, url] } : w));
    } catch (e) {
      setError(errorText(e, "Failed to upload image."));
    } finally {
      setUploading(false);
    }
  };
  return (
    <Screen onRefresh={() => Promise.all([q.refetch(), cs.refetch()])}>
      {flash}
      <Button
        label="Log a defect"
        icon={<Plus size={18} color={colors.primaryForeground} />}
        onPress={() => (setError(null), setCreate({ busId: "", vehicleNo: "", item: "", quantity: "1", rate: "0", desc: "", remarks: "", images: [] }))}
      />
      <QueryState query={q}>
        {() => (
          <>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Stat label="Open" value={count("OPEN")} tone={count("OPEN") ? "danger" : "default"} />
              <Stat label="In workshop" value={count("IN_PROGRESS")} tone="warning" />
              <Stat label="Completed" value={count("COMPLETED")} tone="success" />
            </View>
            <SearchField value={s} onChange={setS} placeholder="Vehicle, item or defect" />
            <Chips<Filter>
              label="Filter by status"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "ALL", label: "All", count: count("ALL") },
                { value: "OPEN", label: "Open", count: count("OPEN") },
                { value: "IN_PROGRESS", label: "In workshop", count: count("IN_PROGRESS") },
                { value: "COMPLETED", label: "Completed", count: count("COMPLETED") },
              ]}
            />
            {shown.length === 0 ? (
              <Card>
                <EmptyState icon={<Wrench size={22} color={colors.mutedForeground} />} title={list.length ? "No repairs match" : "No repair tickets yet"} description={list.length ? "Try another search or filter." : "Log a defect when a bus needs workshop work."} />
              </Card>
            ) : null}
            {paged.items.map((r, i) => {
              const st = STATUS[r.status] ?? { label: r.status, tone: "neutral" as const };
              return (
                <Card key={r.id}>
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>
                        #{r.serialNo || i + 1} · {r.vehicleNo}
                      </Text>
                      <Text style={[TYPE.label, { color: colors.mutedForeground }]}>{formatDate(r.date || r.createdAt)}{r.requestedByName ? ` · ${r.requestedByName}` : ""}</Text>
                    </View>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </View>
                  <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>{r.item}</Text>
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{r.defectDescription || "No notes"}</Text>
                  <KeyValue rows={[["Quantity × rate", `${r.quantity} × ${inr(r.rate)} = ${inr(r.amount)}`], ...(r.remarks ? ([["Remarks", r.remarks]] as Array<[string, string]>) : [])]} />
                  <Photos urls={r.defectImageUrls} label="Defect photo" onOpen={setLightbox} />
                  <Text style={[TYPE.labelStrong, { color: colors.foreground }]}>Work done</Text>
                  <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{r.workDoneDescription || "Not recorded yet"}</Text>
                  <Photos urls={r.workDoneImageUrls} label="Repair photo" onOpen={setLightbox} />
                  <Button variant="secondary" label="Add work proof" onPress={() => (setError(null), setWork({ req: r, desc: r.workDoneDescription || "", images: [...(r.workDoneImageUrls || [])] }))} />
                </Card>
              );
            })}
            {paged.more}
          </>
        )}
      </QueryState>

      <FormSheet
        open={create != null && camFor == null}
        title="Log a defect"
        onClose={() => setCreate(null)}
        primaryLabel="Log defect"
        primaryLoading={add.isPending}
        primaryDisabled={uploading}
        onPrimary={() => {
          if (!create) return;
          if (!create.vehicleNo.trim() || !create.item.trim()) return setError("Enter the vehicle number and the item.");
          const quantity = Number(create.quantity) || 1;
          const rate = Number(create.rate) || 0;
          setError(null);
          add.mutate(
            { vehicleNo: create.vehicleNo.trim(), busId: create.busId || undefined, item: create.item.trim(), quantity, rate, amount: quantity * rate, defectDescription: create.desc.trim(), defectImageUrls: create.images, remarks: create.remarks.trim() },
            { onSuccess: () => (setCreate(null), show("Defect ticket logged.")), onError: (e) => setError(errorText(e, "Failed to create entry.")) }
          );
        }}
      >
        {create ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <OptionPicker
              label="Bus"
              value={create.busId}
              searchable
              onChange={(busId) => {
                const b = cs.data?.buses.find((x) => x.id === Number(busId));
                setCreate({ ...create, busId, vehicleNo: b ? String(b.busNumber) : create.vehicleNo });
              }}
              options={(cs.data?.buses || []).sort((a, b) => a.busNumber - b.busNumber).map((b) => ({ value: String(b.id), label: `Bus ${b.busNumber}`, hint: b.registrationNo }))}
            />
            <Field label="Vehicle number">
              <Input value={create.vehicleNo} onChangeText={(vehicleNo) => setCreate({ ...create, vehicleNo })} autoCapitalize="characters" placeholder="UK 04 PA 1234" />
            </Field>
            <Field label="Item or part">
              <Input value={create.item} onChangeText={(item) => setCreate({ ...create, item })} placeholder="Brake pads" />
            </Field>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field label="Quantity">
                  <Input value={create.quantity} onChangeText={(t) => setCreate({ ...create, quantity: t.replace(/[^0-9]/g, "") })} keyboardType="number-pad" />
                </Field>
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Rate (₹)">
                  <Input value={create.rate} onChangeText={(t) => setCreate({ ...create, rate: t.replace(/[^0-9.]/g, "") })} keyboardType="decimal-pad" />
                </Field>
              </View>
            </View>
            <Text style={[TYPE.label, { color: colors.mutedForeground }]}>Amount: {inr((Number(create.quantity) || 1) * (Number(create.rate) || 0))}</Text>
            <Field label="What is wrong">
              <Input value={create.desc} onChangeText={(desc) => setCreate({ ...create, desc })} multiline style={{ minHeight: 80, textAlignVertical: "top" }} />
            </Field>
            <Photos urls={create.images} label="Defect photo" onOpen={setLightbox} onRemove={(u) => setCreate({ ...create, images: create.images.filter((x) => x !== u) })} />
            <Button variant="secondary" label={uploading ? "Uploading photo…" : "Add a photo"} loading={uploading} icon={<Camera size={16} color={colors.foreground} />} onPress={() => setCamFor("CREATE")} />
            <Field label="Remarks (optional)">
              <Input value={create.remarks} onChangeText={(remarks) => setCreate({ ...create, remarks })} />
            </Field>
          </>
        ) : null}
      </FormSheet>

      <FormSheet
        open={work != null && camFor == null}
        title={work ? `Work done: ${work.req.vehicleNo}` : "Work done"}
        onClose={() => setWork(null)}
        primaryLabel="Save work proof"
        primaryLoading={saveWork.isPending}
        primaryDisabled={uploading}
        onPrimary={() =>
          work &&
          saveWork.mutate(
            { id: work.req.id, body: { workDoneDescription: work.desc.trim(), workDoneImageUrls: work.images } },
            { onSuccess: () => (setWork(null), show("Workshop progress and photos recorded.")), onError: (e) => setError(errorText(e, "Failed to update work details.")) }
          )
        }
      >
        {work ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{work.req.item}</Text>
            <Field label="Work done">
              <Input value={work.desc} onChangeText={(desc) => setWork({ ...work, desc })} multiline style={{ minHeight: 100, textAlignVertical: "top" }} placeholder="Replaced front brake pads" />
            </Field>
            <Photos urls={work.images} label="Repair photo" onOpen={setLightbox} onRemove={(u) => setWork({ ...work, images: work.images.filter((x) => x !== u) })} />
            <Button variant="secondary" label={uploading ? "Uploading photo…" : "Add a photo"} loading={uploading} icon={<Camera size={16} color={colors.foreground} />} onPress={() => setCamFor("WORK")} />
          </>
        ) : null}
      </FormSheet>

      <CameraCapture open={camFor != null} title={camFor === "WORK" ? "Repair photo" : "Defect photo"} onClose={() => setCamFor(null)} onCaptured={onPhoto} />

      <Modal visible={lightbox != null} transparent animationType="fade" onRequestClose={() => setLightbox(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.92)", justifyContent: "center" }}>
          <ScrollView maximumZoomScale={4} contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}>
            {lightbox ? <Image source={{ uri: lightbox }} style={{ width: "100%", aspectRatio: 1 }} resizeMode="contain" accessibilityLabel="Photo" /> : null}
          </ScrollView>
          <View style={{ position: "absolute", top: 48, right: 16 }}>
            <IconButton label="Close photo" icon={<X size={22} color="#ffffff" />} variant="ghost" onPress={() => setLightbox(null)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
