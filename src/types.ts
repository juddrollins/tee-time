export interface TeeTimeResult {
  golfCourseId: number;
  golfCourseName: string;
  golfCourseLogoUrl: string;
  golfCourseVanityName: string;
  subCourseId: number | null;
  subCourseName: string | null;
  subCourseAlias: string;
  teeTimeId: number;
  teeTimeTitle: string | null;
  dateScheduled: string; // ISO 8601 with TZ offset
  teeFeeId: number;
  teeFeeTitle: string;
  priceBeforeTax: number;
  minPlayers: number;
  maxPlayers: number;
  bookedPlayers: number;
}

export type BookingStatus =
  | "pending_booking"
  | "booked"
  | "confirmed"
  | "cancelled"
  | "failed";

export interface BookingRecord {
  id: string;
  teeTimeId: number;
  dateScheduled: string;
  courseName: string;
  priceBeforeTax: number;
  players: number;
  holes: number;
  status: BookingStatus;
  confirmToken: string;
  createdAt: string;
  updatedAt: string;
  failureReason?: string;
}
