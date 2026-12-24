/**
 * User accounts (web /transport-admin/system/users, StaffUsersView): people on your campus (and new accounts
 * without one); invite a user, change a role (only roles you may give, never your own), assign a user without
 * a campus to yours. GET /api/admin/users, POST /api/admin/update-role, POST /api/transport-admin/users.
 * Role rules come from the shared core (src/core/roles.ts), the same as the server's.
 */
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Plus, Users } from "lucide-react-native";
import { api } from "@/api/client";
import { canChangeRole, grantableRoles, roleChoices, ROLE_LABELS, type AppRole } from "@/core/roles";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, ListRow, QueryState, Screen, Stat, WithInfo } from "@/components/ui";
import { TYPE } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { taKeys, useAction } from "../api";
import { Chips, errorText, KeyValue, OptionPicker, SearchField, useFlash, usePaged } from "../components/controls";
import { FormSheet } from "../components/FormSheet";
import { formatDate } from "../lib/format";
import type { UserAccount } from "../types";

const label = (r: string) => ROLE_LABELS[r as AppRole] ?? r;
const tone = (r: string): "red" | "neutral" | "amber" | "blue" => (r === "admin" ? "red" : r === "student" ? "neutral" : r === "driver" || r === "conductor" ? "amber" : "blue");

export function UsersScreen() {
  const { colors } = useTheme();
  const { user: me } = useAuth();
  const q = useQuery({ queryKey: taKeys.users, queryFn: () => api.get<{ users: UserAccount[]; actorCampus?: { id: string; name: string } | null }>("/api/admin/users") });
  const [flash, show] = useFlash();
  const [s, setS] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [open, setOpen] = useState<UserAccount | null>(null);
  const [newRole, setNewRole] = useState("");
  const [invite, setInvite] = useState<{ fullName: string; email: string; phone: string; role: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inv = { invalidate: [taKeys.users], clientState: true };
  const change = useAction((b: { userId: string; role: string }) => api.post<{ campusName?: string }>("/api/admin/update-role", b), inv);
  const create = useAction((b: Record<string, unknown>) => api.post<{ user: { fullName: string; role: string; campusName?: string } }>("/api/transport-admin/users", b), inv);
  const users = q.data?.users || [];
  const campus = q.data?.actorCampus || null;
  const actor = { userId: me?.id || "", role: me?.role || "" };
  const canEdit = (u: UserAccount) => Boolean(campus) && roleChoices(actor.role, u.role).some((r) => r !== u.role && canChangeRole(actor, { userId: u.id, currentRole: u.role }, r).ok);
  const canClaim = (u: UserAccount) => Boolean(campus) && !u.campusId && u.id !== actor.userId && canChangeRole(actor, { userId: u.id, currentRole: u.role }, u.role).ok;
  const shown = useMemo(
    () => users.filter((u) => (roleFilter === "ALL" || u.role === roleFilter) && (!s.trim() || `${u.fullName} ${u.email} ${u.phone || ""}`.toLowerCase().includes(s.trim().toLowerCase()))),
    [users, roleFilter, s]
  );
  const paged = usePaged(shown, 40);
  const count = (r: string) => users.filter((u) => u.role === r).length;
  const roleOptions = grantableRoles(actor.role).map((r) => ({ value: r, label: label(r) }));
  return (
    <Screen onRefresh={() => q.refetch()}>
      {flash}
      <QueryState query={q}>
        {() => (
          <>
            <WithInfo label="User accounts" info={campus ? { text: `Adding or changing a role sets the person to ${campus.name}.` } : null}>
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                {campus ? `People on ${campus.name} and new accounts without a campus.` : "Everyone who can sign in, and what they can access."}
              </Text>
            </WithInfo>
            {!campus ? <Alert tone="warning" title="No campus assigned yet">Ask your administrator to assign your campus before adding users or changing roles.</Alert> : null}
            <Button label="Add user" icon={<Plus size={18} color={colors.primaryForeground} />} disabled={!campus} onPress={() => (setError(null), setInvite({ fullName: "", email: "", phone: "", role: "student" }))} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Stat label="Drivers" value={count("driver")} />
              <Stat label="Conductors" value={count("conductor")} />
              <Stat label="Teachers" value={count("teacher")} />
            </View>
            <SearchField value={s} onChange={setS} placeholder="Name, email or phone" label="Search users" />
            <Chips
              label="Filter by role"
              value={roleFilter}
              onChange={setRoleFilter}
              options={[
                { value: "ALL", label: "All", count: users.length },
                ...["student", "teacher", "driver", "conductor", "transport_manager", "transport_admin", "transport_engineer", "admin"].filter((r) => count(r) > 0).map((r) => ({ value: r, label: label(r), count: count(r) })),
              ]}
            />
            {shown.length === 0 ? (
              <Card>
                <EmptyState icon={<Users size={22} color={colors.mutedForeground} />} title="No users found" description="Try another search or role." />
              </Card>
            ) : null}
            {paged.items.map((u) => (
              <ListRow
                key={u.id}
                label={u.fullName || u.email}
                hint={[u.email, u.campus || "No campus"].filter(Boolean).join(" · ")}
                right={<Badge tone={tone(u.role)}>{label(u.role)}</Badge>}
                onPress={() => (setError(null), setNewRole(u.role), setOpen(u))}
              />
            ))}
            {paged.more}
          </>
        )}
      </QueryState>

      <FormSheet
        open={open != null}
        title={open?.fullName || "User"}
        onClose={() => setOpen(null)}
        primaryLabel={open && canEdit(open) ? "Change role" : undefined}
        primaryDisabled={!open || newRole === open.role || !canChangeRole(actor, { userId: open.id, currentRole: open.role }, newRole).ok}
        primaryLoading={change.isPending}
        onPrimary={() =>
          open &&
          change.mutate(
            { userId: open.id, role: newRole },
            {
              onSuccess: (d) => {
                show(`${open.fullName} is now ${label(newRole)}${d?.campusName ? ` · ${d.campusName}` : ""}.`);
                setOpen(null);
              },
              onError: (e) => setError(`Could not change the role: ${errorText(e)}`),
            }
          )
        }
        footer={
          open && canClaim(open) ? (
            <Button
              variant="secondary"
              label={`Assign to ${campus?.name}`}
              loading={change.isPending}
              onPress={() =>
                change.mutate(
                  { userId: open.id, role: open.role },
                  { onSuccess: () => (show(`${open.fullName} assigned to ${campus?.name}.`), setOpen(null)), onError: (e) => setError(errorText(e)) }
                )
              }
            />
          ) : undefined
        }
      >
        {open ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Card>
              <KeyValue
                rows={[
                  ["Email", open.email],
                  ["Phone", open.phone || "Not set"],
                  ["Role", label(open.role)],
                  ["Campus", open.campus || "Not set"],
                  ["Since", formatDate(open.createdAt)],
                ]}
              />
            </Card>
            {canEdit(open) ? (
              <OptionPicker label="New role" value={newRole} onChange={setNewRole} options={roleChoices(actor.role, open.role).map((r) => ({ value: r, label: label(r) }))} />
            ) : (
              <Text style={[TYPE.body, { color: colors.mutedForeground }]}>
                {open.id === actor.userId ? "You cannot change your own role. Ask someone above you." : "You cannot change the role of this person."}
              </Text>
            )}
          </>
        ) : null}
      </FormSheet>

      <FormSheet
        open={invite != null}
        title="Add user"
        onClose={() => setInvite(null)}
        primaryLabel="Add user"
        primaryLoading={create.isPending}
        onPrimary={() => {
          if (!invite) return;
          if (!invite.fullName.trim() || !/^\S+@\S+\.\S+$/.test(invite.email.trim())) return setError("Enter a full name and a valid email.");
          setError(null);
          create.mutate(
            { fullName: invite.fullName.trim(), email: invite.email.trim().toLowerCase(), phone: invite.phone.trim(), role: invite.role, campusId: "" },
            {
              onSuccess: (d) => {
                setInvite(null);
                show(`Invited ${d.user.fullName} (${label(d.user.role)}${d.user.campusName ? ` · ${d.user.campusName}` : ""}).`);
              },
              onError: (e) => setError(errorText(e, "Could not create the account.")),
            }
          );
        }}
      >
        {invite ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="Full name">
              <Input value={invite.fullName} onChangeText={(fullName) => setInvite({ ...invite, fullName })} />
            </Field>
            <Field label="Institution email" hint="They sign in with this email.">
              <Input value={invite.email} onChangeText={(email) => setInvite({ ...invite, email })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
            </Field>
            <Field label="Phone (optional)">
              <Input value={invite.phone} onChangeText={(phone) => setInvite({ ...invite, phone })} keyboardType="phone-pad" />
            </Field>
            <OptionPicker label="Role" value={invite.role} onChange={(role) => setInvite({ ...invite, role })} options={roleOptions} />
            {campus ? <Text style={[TYPE.label, { color: colors.mutedForeground }]}>The account gets your campus, {campus.name}.</Text> : null}
          </>
        ) : null}
      </FormSheet>
    </Screen>
  );
}
