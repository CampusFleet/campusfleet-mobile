/**
 * Accounts and roles (web: /admin/users and /super-admin/accounts, components/admin/AdminStaffView.tsx).
 * - Administrator: people on their campus (and accounts without a campus); gives roles below administrator.
 * - Super admin: gives the top roles (super admin, administrator, developer) and assigns each person's campus.
 * Who may give which role follows src/core/roles.ts (canChangeRole / roleChoices); the server checks the same rule.
 */
import { useMemo, useState } from "react";
import { Alert as RNAlert, Pressable, StyleSheet, Text, View } from "react-native";
import { Building2, Plus, UserPlus, Users } from "lucide-react-native";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, QueryState, Screen, Skeleton, Stat, WithInfo } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { canChangeRole, grantableRoles, roleChoices, type AppRole } from "@/core/roles";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { useChangeRole, useDirectory, useInviteUser, useSetUserCampus } from "../api";
import { firstRefusal, isAllCampusRole, roleName, roleTone } from "./roles";
import type { CampusOption, Directory, DirectoryUser } from "../schemas";
import { Chips, InfoLine, Muted, SearchInput, SelectField, Sheet, StatCell, StatGrid, errorText, useNotice } from "../shared/ui";

const ROLE_ORDER: AppRole[] = [
  "super_admin",
  "admin",
  "transport_engineer",
  "developer",
  "transport_manager",
  "transport_admin",
  "driver",
  "conductor",
  "teacher",
  "student",
];

const PAGE = 40;

const initialsOf = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export function AccountsScreen({ portal }: { portal: "admin" | "super_admin" }) {
  const query = useDirectory();
  return (
    <Screen onRefresh={() => query.refetch()}>
      <QueryState query={query} skeleton={<Skeleton lines={5} />}>
        {(data) => <Accounts data={data} portal={portal} />}
      </QueryState>
    </Screen>
  );
}

function Accounts({ data, portal }: { data: Directory; portal: "admin" | "super_admin" }) {
  const { colors } = useTheme();
  const { user: me } = useAuth();
  const actor = { userId: me?.id ?? "", role: me?.role ?? portal };
  const isSuperAdmin = actor.role === "super_admin";
  const myCampus = data.actorCampus ?? null;
  const missingActorCampus = !isSuperAdmin && !myCampus;
  const notice = useNotice();

  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [limit, setLimit] = useState(PAGE);
  const [openUserId, setOpenUserId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const counts = useMemo(() => ROLE_ORDER.map((role) => ({ role, count: data.users.filter((u) => u.role === role).length })), [data.users]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      if (!s) return true;
      return u.fullName.toLowerCase().includes(s) || u.email.toLowerCase().includes(s) || Boolean(u.phone && u.phone.includes(q.trim()));
    });
  }, [data.users, q, roleFilter]);
  const openUser = data.users.find((u) => u.id === openUserId) ?? null;

  const gapText: Record<string, { title: string; body: string }> = {
    admin: { title: "Campuses without an administrator", body: "has nobody to manage accounts and campus details. Assign an administrator below." },
    transport_admin: {
      title: "Campuses without a transport admin",
      body: "has nobody to set up buses, routes and shifts. Give someone the Transport admin role below.",
    },
    transport_engineer: {
      title: "Campuses without a transport engineer",
      body: "has nobody to change transit settings, cameras or readers. Give someone the Transport engineer role below.",
    },
  };

  return (
    <>
      <View style={{ gap: SPACING.xs }}>
        <Text style={[TYPE.pageTitle, { color: colors.foreground }]}>Accounts and roles</Text>
        <WithInfo
          label="Accounts and roles"
          info={
            isSuperAdmin
              ? { text: "Each administrator manages one campus. You pick it when you make someone an administrator." }
              : myCampus
                ? { text: `Adding or changing a role sets the person to ${myCampus.name}.` }
                : null
          }
        >
          <Muted>
            {isSuperAdmin
              ? "Super admins, administrators and developers."
              : myCampus
                ? `People on ${myCampus.name} and new accounts without a campus.`
                : "Find people and change what they can open."}
          </Muted>
        </WithInfo>
      </View>

      {notice.node}

      {missingActorCampus ? (
        <Alert tone="warning" title="No campus assigned yet">
          Ask a super admin to assign your campus before adding users or changing roles.
        </Alert>
      ) : null}

      {(["admin", "transport_admin", "transport_engineer"] as const).map((role) => {
        const names = data.gaps.filter((g) => g.role === role).map((g) => g.name);
        if (!names.length) return null;
        return (
          <Alert key={role} tone="warning" title={gapText[role].title}>
            {names.join(", ")} {gapText[role].body}
          </Alert>
        );
      })}

      <Button
        label="Add user"
        icon={<Plus size={18} color={colors.primaryForeground} />}
        disabled={missingActorCampus}
        onPress={() => setAddOpen(true)}
      />

      <StatGrid>
        {counts
          .filter((c) => c.count > 0 || ["admin", "transport_admin", "driver", "conductor", "teacher", "student"].includes(c.role))
          .map((c) => (
            <StatCell key={c.role}>
              <Stat label={roleName(c.role)} value={c.count} />
            </StatCell>
          ))}
      </StatGrid>

      <SearchInput
        value={q}
        onChangeText={(v) => {
          setQ(v);
          setLimit(PAGE);
        }}
        placeholder="Search name, email or phone"
      />
      <Chips
        label="Filter by role"
        value={roleFilter}
        onChange={(v) => {
          setRoleFilter(v);
          setLimit(PAGE);
        }}
        options={[
          { value: "ALL", label: `All roles (${data.users.length})` },
          ...counts.filter((c) => c.count > 0).map((c) => ({ value: c.role, label: `${roleName(c.role)} (${c.count})` })),
        ]}
      />

      {filtered.length === 0 ? (
        <Card>
          <EmptyState icon={<Users size={24} color={colors.mutedForeground} />} title="No matching users" description="Try another name or role." />
        </Card>
      ) : (
        <View style={{ gap: SPACING.sm }}>
          <Muted>
            Showing {Math.min(limit, filtered.length)} of {filtered.length}
          </Muted>
          {filtered.slice(0, limit).map((u) => (
            <PersonRow key={u.id} user={u} isMe={u.id === actor.userId} onPress={() => setOpenUserId(u.id)} />
          ))}
          {filtered.length > limit ? <Button variant="secondary" label={`Show ${Math.min(PAGE, filtered.length - limit)} more`} onPress={() => setLimit((n) => n + PAGE)} /> : null}
        </View>
      )}

      <PersonSheet
        user={openUser}
        onClose={() => setOpenUserId(null)}
        actor={actor}
        campuses={data.campuses}
        myCampus={myCampus}
        missingActorCampus={missingActorCampus}
        onDone={(text) => notice.show("success", text)}
      />
      <AddUserSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        actorRole={actor.role}
        campuses={data.campuses}
        myCampus={myCampus}
        onDone={(text) => notice.show("success", text)}
      />
    </>
  );
}

function PersonRow({ user, isMe, onPress }: { user: DirectoryUser; isMe: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const campus = isAllCampusRole(user.role) ? "All campuses" : user.campus || (user.campusId ? "Not set" : "No campus");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${user.fullName}${isMe ? " (you)" : ""}. ${roleName(user.role)}. ${campus}`}
      accessibilityHint="Opens role and campus options"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.subtle : colors.card, borderColor: colors.border }]}
    >
      <View style={[styles.avatar, { backgroundColor: colors.brandSoft }]}>
        <Text style={[TYPE.labelStrong, { color: colors.primary }]}>{initialsOf(user.fullName)}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground, flexShrink: 1 }]} numberOfLines={1}>
            {user.fullName}
          </Text>
          {isMe ? <Badge tone="blue">You</Badge> : null}
        </View>
        <Text style={[TYPE.label, { color: colors.mutedForeground }]} numberOfLines={1}>
          {user.email || "Email not set"}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Badge tone={roleTone(user.role)}>{roleName(user.role)}</Badge>
          {!isAllCampusRole(user.role) && !user.campusId ? (
            <Badge tone="amber">No campus</Badge>
          ) : (
            <Badge icon={<Building2 size={12} color={colors.mutedForeground} />}>{campus}</Badge>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function PersonSheet({
  user,
  onClose,
  actor,
  campuses,
  myCampus,
  missingActorCampus,
  onDone,
}: {
  user: DirectoryUser | null;
  onClose: () => void;
  actor: { userId: string; role: string };
  campuses: CampusOption[];
  myCampus: CampusOption | null;
  missingActorCampus: boolean;
  onDone: (text: string) => void;
}) {
  const { colors } = useTheme();
  const changeRole = useChangeRole();
  const setCampus = useSetUserCampus();
  const [promoCampus, setPromoCampus] = useState<string>("");
  const [pendingAdmin, setPendingAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSuperAdmin = actor.role === "super_admin";

  if (!user) return null;
  const isMe = user.id === actor.userId;
  const target = { userId: user.id, currentRole: user.role };
  const choices = roleChoices(actor.role, user.role).filter((r) => r !== user.role && canChangeRole(actor, target, r).ok);
  const canEditRole = !missingActorCampus && choices.length > 0;
  const blockedReason = isMe
    ? "You cannot change your own role. Ask someone above you."
    : missingActorCampus
      ? "Ask a super admin to assign your campus first."
      : choices.length === 0
        ? firstRefusal(actor, target, roleChoices(actor.role, user.role).filter((r) => r !== user.role))
        : null;
  const canClaim =
    !isSuperAdmin && !missingActorCampus && !user.campusId && !isMe && Boolean(myCampus) && canChangeRole(actor, target, user.role).ok;
  const busy = changeRole.isPending || setCampus.isPending;

  const close = () => {
    setPendingAdmin(false);
    setError(null);
    onClose();
  };

  const runRoleChange = (role: string, campusId?: string) => {
    setError(null);
    changeRole.mutate(
      { userId: user.id, role, ...(campusId !== undefined ? { campusId } : {}) },
      {
        onSuccess: (res) => {
          const where = res?.campusName ? ` · ${res.campusName}` : isAllCampusRole(role) ? " · All campuses" : "";
          onDone(`${user.fullName} is now ${roleName(role)}${where}.`);
          close();
        },
        onError: (e) => setError(`Could not change the role: ${errorText(e)}`),
      }
    );
  };

  const pickRole = (role: AppRole) => {
    if (isSuperAdmin && role === "admin" && !user.campusId) {
      setPromoCampus(campuses[0]?.id ?? "");
      setPendingAdmin(true);
      return;
    }
    const campusNote = !isSuperAdmin && myCampus && !user.campusId ? ` They will be assigned to ${myCampus.name}.` : "";
    RNAlert.alert(
      `Change ${user.fullName}'s role?`,
      `${user.fullName} will get ${roleName(role)} access the next time the app or page loads.${campusNote}`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Change role", style: role === "admin" || role === "super_admin" ? "destructive" : "default", onPress: () => runRoleChange(role) },
      ]
    );
  };

  const pickCampus = (campusId: string) => {
    if (!campusId || campusId === user.campusId) return;
    const name = campuses.find((c) => c.id === campusId)?.name || campusId;
    RNAlert.alert(
      `Assign ${user.fullName} to ${name}?`,
      user.campusId ? `${user.fullName} will move from ${user.campus || "their current campus"} to ${name}.` : `${user.fullName} will only see and manage ${name}.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Save campus",
          onPress: () => {
            setError(null);
            setCampus.mutate(
              { userId: user.id, campusId },
              {
                onSuccess: (res) => {
                  onDone(`${user.fullName} is now on ${res?.campusName || name}.`);
                  close();
                },
                onError: (e) => setError(errorText(e, "Could not update the campus.")),
              }
            );
          },
        },
      ]
    );
  };

  const claim = () => {
    if (!myCampus) return;
    RNAlert.alert(`Assign ${user.fullName} to ${myCampus.name}?`, `${user.fullName} has no campus yet. Assigning them puts them under ${myCampus.name}.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Assign campus", onPress: () => runRoleChange(user.role) },
    ]);
  };

  return (
    <Sheet open onClose={close} title={pendingAdmin ? `Choose campus for ${user.fullName}` : user.fullName} subtitle={pendingAdmin ? undefined : user.email || "Email not set"}>
      {pendingAdmin ? (
        <>
          <Muted>Each administrator manages exactly one campus. Pick the campus for {user.fullName}.</Muted>
          <Field label="Campus">
            <SelectField
              accessibilityLabel="Campus"
              value={promoCampus}
              onChange={setPromoCampus}
              options={campuses.map((c) => ({ value: c.id, label: c.name }))}
              searchable={campuses.length > 8}
            />
          </Field>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <View style={{ flexDirection: "row", gap: SPACING.sm }}>
            <Button variant="secondary" label="Back" style={{ flex: 1 }} onPress={() => setPendingAdmin(false)} />
            <Button label="Promote & assign" style={{ flex: 1 }} loading={busy} disabled={!promoCampus} onPress={() => runRoleChange("admin", promoCampus)} />
          </View>
        </>
      ) : (
        <>
          <Card>
            <InfoLine label="Role" value={<Badge tone={roleTone(user.role)}>{roleName(user.role)}</Badge>} />
            <InfoLine label="Campus" value={isAllCampusRole(user.role) ? "All campuses" : user.campus || "No campus"} />
            <InfoLine label="Sign-in" value={user.provider || "Not set"} />
            <InfoLine label="Phone" value={user.phone || "Not set"} />
          </Card>

          {error ? <Alert tone="danger">{error}</Alert> : null}

          <Field label="Change role" hint={canEditRole ? "Only roles you may give are listed." : undefined} error={!canEditRole ? blockedReason : null}>
            <SelectField
              accessibilityLabel={`Change role for ${user.fullName}`}
              value={user.role as AppRole}
              disabled={!canEditRole || busy}
              onChange={pickRole}
              options={(canEditRole ? [user.role as AppRole, ...choices] : [user.role as AppRole]).map((r) => ({
                value: r,
                label: roleName(r),
                hint: r === user.role ? "Current role" : undefined,
              }))}
            />
          </Field>

          {isSuperAdmin && !isMe && !isAllCampusRole(user.role) && campuses.length > 0 ? (
            <Field label="Campus" hint="Administrators and other staff work on one campus.">
              <SelectField
                accessibilityLabel={`Assign campus for ${user.fullName}`}
                value={user.campusId ?? ""}
                disabled={busy}
                onChange={pickCampus}
                placeholder="No campus"
                searchable={campuses.length > 8}
                options={campuses.map((c) => ({ value: c.id, label: c.name }))}
              />
            </Field>
          ) : null}

          {canClaim && myCampus ? (
            <Button variant="secondary" label={`Assign to ${myCampus.name}`} loading={busy} onPress={claim} />
          ) : null}
        </>
      )}
    </Sheet>
  );
}

function AddUserSheet({
  open,
  onClose,
  actorRole,
  campuses,
  myCampus,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  actorRole: string;
  campuses: CampusOption[];
  myCampus: CampusOption | null;
  onDone: (text: string) => void;
}) {
  const { colors } = useTheme();
  const isSuperAdmin = actorRole === "super_admin";
  const roles = grantableRoles(actorRole);
  const invite = useInviteUser();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<AppRole>(isSuperAdmin ? "admin" : "student");
  const [campusId, setCampusId] = useState<string>(campuses[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setFullName("");
    setEmail("");
    setPhone("");
    setRole(isSuperAdmin ? "admin" : "student");
    setCampusId(campuses[0]?.id ?? "");
    setError(null);
  };

  const submit = () => {
    setError(null);
    if (fullName.trim().length < 2) return setError("Enter the full name.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a valid email.");
    if (phone.trim() && !/^\+?[0-9 ]{7,20}$/.test(phone.trim())) return setError("Enter a valid phone number.");
    if (isSuperAdmin && role === "admin" && !campusId) return setError("Choose a campus for this administrator.");
    invite.mutate(
      {
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        role,
        campusId: isSuperAdmin && role === "admin" ? campusId : "",
      },
      {
        onSuccess: (res) => {
          const u = res?.user;
          const where = u?.campusName ? ` · ${u.campusName}` : isAllCampusRole(u?.role ?? role) ? " · All campuses" : "";
          onDone(`Invited ${u?.fullName ?? fullName.trim()} (${roleName(u?.role ?? role)}${where}).`);
          reset();
          onClose();
        },
        onError: (e) => setError(errorText(e, "Could not create the account.")),
      }
    );
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add user"
      footer={
        <>
          <Button variant="secondary" label="Cancel" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Add user" style={{ flex: 1 }} loading={invite.isPending} icon={<UserPlus size={16} color={colors.primaryForeground} />} onPress={submit} />
        </>
      }
    >
      <Field label="Full name">
        <Input value={fullName} onChangeText={setFullName} placeholder="e.g. Ramesh Chandra" autoComplete="off" accessibilityLabel="Full name" />
      </Field>
      <Field label="Email">
        <Input
          value={email}
          onChangeText={setEmail}
          placeholder="name@gehu.ac.in"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Email"
        />
      </Field>
      <Field label="Phone (optional)">
        <Input value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" accessibilityLabel="Phone" />
      </Field>
      <Field label="Role">
        <SelectField accessibilityLabel="Role" value={role} onChange={setRole} options={roles.map((r) => ({ value: r, label: roleName(r) }))} />
      </Field>
      <Field label="Campus">
        {isSuperAdmin && role === "admin" ? (
          <SelectField
            accessibilityLabel="Campus"
            value={campusId}
            onChange={setCampusId}
            searchable={campuses.length > 8}
            options={campuses.map((c) => ({ value: c.id, label: c.name }))}
          />
        ) : (
          <View style={[styles.readonly, { backgroundColor: colors.subtle, borderColor: colors.border }]}>
            <Text style={[TYPE.body, { color: colors.mutedForeground }]}>{isSuperAdmin ? "All campuses" : myCampus?.name || "Not assigned"}</Text>
          </View>
        )}
      </Field>
      {!isSuperAdmin && myCampus ? <Muted>New accounts added by you are automatically assigned to {myCampus.name}.</Muted> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.md, padding: SPACING.md, borderRadius: RADII.card, borderWidth: 1, minHeight: 64 },
  avatar: { width: 40, height: 40, borderRadius: RADII.control, alignItems: "center", justifyContent: "center" },
  readonly: { minHeight: 46, borderRadius: RADII.control, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
});
