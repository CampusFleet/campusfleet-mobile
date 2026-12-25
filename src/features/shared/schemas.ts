/**
 * Response shapes shared by the student, teacher and common screens (checked at the API boundary).
 * Mirrors the web types (lib/students/ride.ts, lib/notifications/inbox.ts, types/chat.ts,
 * lib/super-admin/inter-campus-rsvp.ts). No trip ids: the server never sends them to riders.
 */
import { z } from "zod";
import { validationLocksSchema } from "@/lib/boarding-locks";

const str = z.string();
const nstr = z.string().nullish().transform((v) => v ?? null);
const nnum = z.number().nullish().transform((v) => v ?? null);

export const RideStopSchema = z.object({
  id: str,
  name: str,
  latitude: z.number(),
  longitude: z.number(),
  order: z.number().default(0),
  plannedTime: nstr,
  estimatedTime: z.boolean().optional(),
  skipped: z.boolean().optional(),
});

export const PendingRideSchema = z.object({
  shiftName: nstr,
  date: str,
  departureTime: nstr,
  farePaise: z.number(),
  shortPaise: z.number(),
  cutoffAt: str,
});

export const InterCampusNoticeSchema = z.object({
  title: str,
  originCampusName: nstr,
  destinationCampusName: nstr,
  returnDate: nstr,
  returnDepartureTime: nstr,
  pausedScopes: z.array(z.enum(["FULL_DAY", "HOME_TO_CAMPUS", "CAMPUS_TO_HOME"])).default([]),
});

export const RideSchema = z.object({
  hasRide: z.boolean(),
  busId: nnum,
  busNumber: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? null : String(v))),
  busModel: nstr,
  registrationNo: nstr,
  capacity: nnum,
  shiftName: nstr,
  tripDate: nstr,
  departureTime: nstr,
  arrivalTime: nstr,
  direction: nstr,
  reservationStatus: nstr,
  cancelledReturnNote: nstr,
  routeName: nstr,
  routeColor: nstr,
  stops: z.array(RideStopSchema).default([]),
  myStopId: nstr,
  myStopLandmark: nstr,
  home: z.object({ latitude: z.number(), longitude: z.number() }).nullish().transform((v) => v ?? null),
  campus: z.object({ name: nstr, latitude: z.number(), longitude: z.number() }).nullish().transform((v) => v ?? null),
  conductor: z.object({ name: nstr, phone: nstr }).nullish().transform((v) => v ?? null),
  paymentPending: PendingRideSchema.nullish().transform((v) => v ?? null),
  interCampusNotice: InterCampusNoticeSchema.nullish().transform((v) => v ?? null),
});
export type Ride = z.infer<typeof RideSchema>;
export type PendingRide = z.infer<typeof PendingRideSchema>;

export const RideLiveSchema = z.object({
  status: z.enum(["NO_RIDE", "SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "DELAYED"]),
  currentStopIndex: nnum,
  delayMinutes: z.number().default(0),
  boarded: z.boolean().default(false),
  seat: nstr,
  bus: z
    .object({ latitude: z.number(), longitude: z.number(), speedKmh: z.number().default(0), headingDeg: z.number().default(0), ageSeconds: z.number().default(9999) })
    .nullish()
    .transform((v) => v ?? null),
  halt: z.object({ status: str, updatedAt: str }).nullish().transform((v) => v ?? null),
});
export type RideLive = z.infer<typeof RideLiveSchema>;

export const RideResponse = z.object({ ride: RideSchema });
export const RideLiveResponse = z.object({ live: RideLiveSchema });

export const InboxItemSchema = z.object({
  id: str,
  title: str,
  message: z.string().default(""),
  type: nstr,
  url: nstr,
  isRead: z.boolean(),
  createdAt: nstr,
});
export type InboxItem = z.infer<typeof InboxItemSchema>;
export const InboxResponse = z.object({ items: z.array(InboxItemSchema), unread: z.number().default(0) });
export type Inbox = z.infer<typeof InboxResponse>;

export const RsvpInviteSchema = z.object({
  title: str,
  originCampusName: z.string().default(""),
  destinationCampusName: z.string().default(""),
  tripDate: str,
  departureTime: z.string().default(""),
  returnDate: nstr,
  returnDepartureTime: nstr,
  busNumber: nnum,
  rsvpStatus: z.enum(["INVITED", "ACCEPTED", "DECLINED", "EXPIRED"]),
  cutoffAt: nstr,
  cutoffPassed: z.boolean().default(false),
  tripCancelled: z.boolean().default(false),
  manifestLocked: z.boolean().default(false),
  riderRole: z.enum(["STUDENT", "TEACHER"]).optional(),
  groupRef: z.string().optional(),
});
export type RsvpInvite = z.infer<typeof RsvpInviteSchema>;
export const RsvpMineResponse = z.object({ invites: z.array(RsvpInviteSchema).default([]) });

export const ChatConversationSchema = z.object({
  id: str,
  type: z.string().default("GROUP"),
  name: z.string().default("Chat"),
  description: z.string().nullish(),
  category: z.string().nullish(),
  busNumber: z.union([z.string(), z.number()]).nullish(),
  memberIds: z.array(z.string()).default([]),
  adminIds: z.array(z.string()).nullish(),
  lastMessage: z.object({ text: z.string().default(""), senderId: z.string().default(""), senderName: z.string().default(""), createdAt: z.string().default("") }).nullish(),
  unreadCount: z.number().nullish(),
  isPinned: z.boolean().nullish(),
  updatedAt: z.string().nullish(),
});
export type ChatConversation = z.infer<typeof ChatConversationSchema>;
export const ConversationsResponse = z.object({
  conversations: z.array(ChatConversationSchema).default([]),
  busNotice: z.object({ left: z.array(z.string()), joined: z.array(z.string()), at: z.string() }).nullish(),
});

export const ChatPollSchema = z.object({
  question: str,
  options: z.array(z.object({ id: str, text: str, votes: z.number().default(0), voterIds: z.array(z.string()).default([]) })),
  allowMultiple: z.boolean().nullish(),
  totalVotes: z.number().default(0),
  closed: z.boolean().nullish(),
});
export type ChatPoll = z.infer<typeof ChatPollSchema>;

export const ChatMessageSchema = z.object({
  id: str,
  mine: z.boolean().optional(),
  conversationId: str,
  senderId: z.string().default(""),
  senderName: z.string().default(""),
  senderRole: z.string().nullish(),
  text: z.string().default(""),
  isEdited: z.boolean().nullish(),
  poll: ChatPollSchema.nullish(),
  attachments: z
    .array(z.object({ type: z.string(), url: z.string().default(""), name: z.string().nullish(), latitude: z.number().nullish(), longitude: z.number().nullish() }))
    .nullish(),
  reactions: z.array(z.object({ emoji: str, count: z.number(), userIds: z.array(z.string()).default([]) })).nullish(),
  replyTo: z.object({ id: str, senderName: z.string().default(""), text: z.string().default("") }).nullish(),
  createdAt: z.string().default(""),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export const MessagesResponse = z.object({ messages: z.array(ChatMessageSchema).default([]) });

export const ChatSettingsSchema = z.object({
  userId: z.string().optional(),
  fullName: z.string().nullish(),
  about: z.string().nullish(),
  templates: z.array(z.object({ id: str, title: str, message: str })).nullish(),
  notifications: z.object({ sound: z.boolean().default(true), mentionsOnly: z.boolean().default(false) }).nullish(),
});
export type ChatSettings = z.infer<typeof ChatSettingsSchema>;
export const ChatSettingsResponse = z.object({ settings: ChatSettingsSchema });

/** validation_locks, normalised like the web (gps missing → on, gpsRadiusM clamped, faceIdBusIds cleaned): lib/boarding-locks.ts. */
export const ValidationLocksSchema = validationLocksSchema;
export type Locks = z.infer<typeof ValidationLocksSchema>;
export const FleetSettingsResponse = z.object({
  settings: z.object({ attendanceMode: z.string().nullish(), validationLocks: ValidationLocksSchema.nullish() }).nullish(),
});

export const SessionUserResponse = z.object({
  user: z
    .object({
      id: str,
      email: z.string().default(""),
      fullName: z.string().nullish(),
      role: z.string().default("student"),
      campusId: z.string().nullish(),
      campus: z.string().nullish(),
      photoUrl: z.string().nullish(),
      phone: z.string().nullish(),
    })
    .nullable(),
});
export type SessionUser = NonNullable<z.infer<typeof SessionUserResponse>["user"]>;

export const NotifPrefsResponse = z.object({
  preferences: z
    .object({
      allEmails: z.boolean().optional(),
      notifDefault: z.boolean().optional(),
      notifTrip: z.boolean().optional(),
      notifBilling: z.boolean().optional(),
      notifGeneral: z.boolean().optional(),
      arrivalCall: z.boolean().optional(),
    })
    .passthrough()
    .default({}),
});
/** Email switches, plus `arrivalCall`: ring this phone (bus call) when the bus is 5 min from the student's stop. */
export type NotifPrefs = { allEmails: boolean; notifDefault: boolean; notifTrip: boolean; notifBilling: boolean; notifGeneral: boolean; arrivalCall: boolean };
