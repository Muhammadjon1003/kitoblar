/**
 * types/index.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Central TR § 2 aligned database schema definitions.
 * All interfaces map 1-to-1 to the Neon PostgreSQL table columns.
 * No legacy fields (debt, lessons, stream) are present.
 */

// ─── Order State Machine (TR § 3) ─────────────────────────────────────────────
// Strict linear progression with two side-exit states.
export type OrderStatus =
  | 'PENDING_APPROVAL' // Awaiting Manager/SuperAdmin approval (90-day rule)
  | 'CREATED'    // Teacher submitted; Cashier must collect payment
  | 'PAID'       // Cashier confirmed receipt; awaiting Logistics
  | 'ORDERED'    // Logistics routed to supplier via Telegram CDN
  | 'ARRIVED'    // Physical books received at learning center
  | 'GIVEN'      // Final delivery to student (terminal success state)
  | 'CANCELLED'  // Order aborted; refund processed externally
  | 'RETURNED'   // Book decoupled from student; returned to warehouse
  | 'REASSIGNED'
  | 'Ombordan biriktirildi';

// ─── RBAC Roles (TR § 1) ──────────────────────────────────────────────────────
export type UserRole = 'TEACHER' | 'CASHIER' | 'LOGISTICS' | 'MANAGER' | 'SUPER_ADMIN';

export interface WarehouseStockItem {
  id: number;
  fileId: string;
  title: string;
  quantity: number;
  updatedAt: string;
}

// ─── TR § 2: users table (display only — auth not in frontend scope) ──────────
export interface Teacher {
  id: string;
  name: string;
  username: string;
}

// ─── TR § 2: groups table ─────────────────────────────────────────────────────
export interface Group {
  id: string;
  groupName: string;
  teacherName: string;        // Free-text teacher display name
  subjectCategory: string;    // Subject / category label
  startDate: string;          // ISO date string
  endDate: string;            // ISO date string
  orderIntervalDays: number;  // Used for TR § 5 window calculation
  createdAt?: string;         // ISO creation date
  studentCount?: number;      // Computed count from API
}

// ─── TR § 2: students table ──────────────────────────────────────────────────
export interface Student {
  id: string;
  fullName: string;    // Full name from DB
  name: string;        // Alias for fullName (kept for backward compat with existing views)
  phoneNumber: string; // Contact phone
  groupId: string;     // FK → groups.id
  groupName?: string;  // Denormalised from API join
  joinedAt: string;    // ISO date of enrollment
  createdAt: string;   // Alias for joinedAt (backward compat)
}

// ─── TR § 2: inventory table ──────────────────────────────────────────────────
export interface InventoryItem {
  id: string;
  title: string;
  tgFileId: string;   // Telegram cloud storage reference (binary never hits server)
  isReturned: boolean; // true = available as reusable warehouse stock
  bookCost: number;   // Wholesale procurement cost (TR § 6: Σ book_cost)
  price?: number;     // Custom logistics/manager selling price (so'm)
  categoryName?: string;
  isSet?: boolean;
  setDetails?: string;
}

export interface SubBookFile {
  name: string;
  fileId: string;
  isMain?: boolean;
  fileType?: 'MAIN' | 'COVER' | 'SUPPLEMENT';
  parentFileId?: string;
}

// ─── TR § 2: orders table (central state-machine table) ───────────────────────
export interface Order {
  id: string;
  studentId: string;  // FK → students.id
  groupId: string;    // Snapshot FK → groups.id
  bookId: string;     // FK → inventory.id
  status: OrderStatus;
  amountPaid: number; // TR § 6: Σ amount_paid (cash inflow)
  bookCost: number;   // Snapshot of wholesale cost (tan narxi) — set by cashier at arrival
  sotuvNarxi: number; // Manager-set selling price locked at order creation time
  comment: string;    // Teacher-authored custom note
  updatedAt: string;  // ISO date of last state transition
  createdAt?: string; // ISO date of creation
}

// ─── TR § 5: system_notifications table ───────────────────────────────────────
export interface SystemNotification {
  id: string;
  userId?: string;     // Target user ID or teacher username/name
  teacherName?: string;// Associated teacher name
  title?: string;      // Short notification title
  message: string;     // Main notification body
  type: 'IMMEDIATE_ORDER_REQUIRED' | 'ORDER_WINDOW_APPROACHING' | 'STUDENT_JOIN_FOLLOWUP' | 'GROUP_INTERVAL_DUE';
  isRead: boolean;
  time?: string;       // Human readable date/time (e.g. bugun 14:20)
  variant?: 'info' | 'warning' | 'success';
  createdAt: string;
}

// ─── UI helpers (not DB-mapped) ───────────────────────────────────────────────
export interface AppToast {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

/** Payload for teacher's bulk order submission */
export interface BulkOrderItem {
  studentId: string;
  groupId: string;
  bookId: string;
  comment: string;
}

/** Logged-in staff user credentials and role */
export interface AuthUser {
  id: string;
  fullName: string;
  username: string;
  role: UserRole;
  createdAt?: string;
}

/** Sub-page keys per role for sidebar navigation */
export type SubPage =
  | 'orders'        // TEACHER
  | 'pipeline'      // CASHIER
  | 'management'    // CASHIER
  | 'payments'      // CASHIER
  | 'warehouse'     // LOGISTICS
  | 'supplier'      // LOGISTICS
  | 'history'       // LOGISTICS — buyurtmalar tarixi
  | 'books'         // LOGISTICS — darsliklar katalogi & narx sozlamasi
  | 'inbound'       // LOGISTICS
  | 'analytics'     // MANAGER
  | 'ledger'        // MANAGER
  | 'coverage'      // MANAGER
  | 'groups'        // MANAGER — groups management
  | 'users'         // MANAGER — staff accounts management
  | 'narxsozlama'   // MANAGER — price settings
  | 'approvals'     // MANAGER / SUPER_ADMIN — 90-day order approvals
  | 'admin_console';// SUPER_ADMIN — developer / superadmin control console
