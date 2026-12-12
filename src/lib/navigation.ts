import {
  Sprout,
  Award,
  Bell,
  LayoutDashboard,
  Users,
  UserSquare2,
  Library,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  FileCheck,
  Wallet,
  ReceiptText,
  Building2,
  PiggyBank,
  AlertCircle,
  BarChart3,
  Settings,
  Briefcase,
  Megaphone,
  MessageSquare,
  MessagesSquare,
  MessageCircle,
  Sparkles,
  CalendarDays,
  GraduationCap,
  UserCheck,
  FileText,
  Download,
  Video,
  BookMarked,
  Tablet,
  ClipboardList,
  ClipboardCheck,
  UserPlus,
  Newspaper,
  Heart,
  Layers,
  ShieldAlert,
  Grid3x3,
  BookA,
  BookOpenText,
  Turtle,
  Gamepad2,
  Dice5,
  HeartPulse,
  Crown,
  Languages,
  Info,
  Target,
  Map,
  Ghost,
  ShieldCheck,
  Atom,
} from "lucide-react";
import { UserRole } from "./permissions";

export interface NavItem {
  title: string;
  url: string;
  icon: any;
  roles?: UserRole[];
}

export interface NavGroup {
  label: string;
  icon: any;
  items: NavGroupItem[];
  section?: string;
}

export interface NavGroupItem {
  title: string;
  url: string;
  icon: any;
}

export type AdminNavEntry = { title: string; url: string; icon: any; section?: string } | NavGroup;

export const isNavGroup = (e: AdminNavEntry): e is NavGroup => 'items' in e;

const COMMUNITY_ITEMS: NavGroupItem[] = [
  { title: "Student Council", url: "/council", icon: Users },
  { title: "Student Forum", url: "/student-forum", icon: MessagesSquare },
  { title: "Announcements", url: "/announcements", icon: Megaphone },
  { title: "Chat", url: "/chat", icon: MessageCircle },
  { title: "Social Space", url: "/social", icon: Sparkles },
  { title: "News", url: "/news", icon: Newspaper },
];

const LEARNING_TOOL_ITEMS: NavGroupItem[] = [
  { title: "Learning Quest", url: "/games/language-quest", icon: Languages },
  { title: "Mon Language", url: "/mon-language", icon: BookOpenText },
  { title: "Dictionary", url: "/dictionary", icon: BookA },
];

const LEARNER_LEARNING_TOOL_ITEMS: NavGroupItem[] = [
  { title: "Daily Quest", url: "/daily-quest", icon: Target },
  ...LEARNING_TOOL_ITEMS,
];

const TEACHING_SECTION = "Teaching & learning";
const STUDENTS_SECTION = "Students & families";
const OFFICE_SECTION = "School office";
const ACCOUNT_SECTION = "Account";

export const ADMIN_NAV: AdminNavEntry[] = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  {
    label: "Teaching",
    icon: BookOpen,
    section: TEACHING_SECTION,
    items: [
      { title: "Timetable", url: "/timetable", icon: CalendarDays },
      { title: "Classes", url: "/classes", icon: BookOpen },
      { title: "Subjects", url: "/subjects", icon: BookOpenCheck },
      { title: "Courses", url: "/courses", icon: BookMarked },
      { title: "Classwork", url: "/classwork", icon: Layers },
      { title: "Homework", url: "/teacher/homework", icon: FileText },
      { title: "Flashcards", url: "/flashcards", icon: Layers },
    ],
  },
  {
    label: "Exams & Grades",
    icon: FileCheck,
    section: TEACHING_SECTION,
    items: [
      { title: "Exams", url: "/exams", icon: FileCheck },
      { title: "Gradebook", url: "/gradebook", icon: ClipboardList },
      { title: "GED Readiness", url: "/gradebook/ged-readiness", icon: GraduationCap },
      { title: "Class Performance", url: "/gradebook/reports", icon: BarChart3 },
      { title: "Documents", url: "/documents", icon: FileText },
    ],
  },
  {
    label: "Attendance",
    icon: CalendarCheck,
    section: TEACHING_SECTION,
    items: [
      { title: "Daily Reports", url: "/attendance/reports", icon: CalendarCheck },
      { title: "Session Reports", url: "/attendance/session-reports", icon: CalendarDays },
      { title: "Analytics", url: "/analytics/attendance", icon: BarChart3 },
      { title: "Focus Monitor", url: "/focus-monitor", icon: ShieldAlert },
    ],
  },
  { label: "Learning Tools", icon: GraduationCap, section: TEACHING_SECTION, items: LEARNING_TOOL_ITEMS },
  {
    label: "Library & Videos",
    icon: Library,
    section: TEACHING_SECTION,
    items: [
      { title: "Library", url: "/library", icon: Library },
      { title: "Book Catalog", url: "/books", icon: BookMarked },
      { title: "E-Library", url: "/elibrary", icon: Tablet },
      { title: "Reading Analytics", url: "/elibrary/analytics", icon: BarChart3 },
      { title: "Video Lessons", url: "/videos", icon: Video },
    ],
  },
  { title: "Games", url: "/games", icon: Gamepad2, section: TEACHING_SECTION },
  {
    label: "Students",
    icon: Users,
    section: STUDENTS_SECTION,
    items: [
      { title: "Students", url: "/students", icon: Users },
      { title: "Admissions", url: "/admissions", icon: UserPlus },
      { title: "Placement tests", url: "/placement-results", icon: ClipboardCheck },
      { title: "Family inbox", url: "/family/inbox", icon: MessageSquare },
    ],
  },
  {
    label: "Student Life",
    icon: Sprout,
    section: STUDENTS_SECTION,
    items: [
      { title: "Student Duties", url: "/duties", icon: CalendarCheck },
      { title: "Participation", url: "/participation", icon: Sprout },
      { title: "Conduct", url: "/conduct", icon: ShieldAlert },
      { title: "Student Success", url: "/student-success", icon: HeartPulse },
      { title: "Cases", url: "/cases", icon: AlertCircle },
    ],
  },
  { label: "Community", icon: MessageSquare, section: STUDENTS_SECTION, items: COMMUNITY_ITEMS },
  {
    label: "Staff & HR",
    icon: UserSquare2,
    section: OFFICE_SECTION,
    items: [
      { title: "Teachers", url: "/teachers", icon: UserSquare2 },
      { title: "Staff", url: "/staff", icon: Users },
      { title: "Volunteer Documents", url: "/documents/volunteers", icon: FileText },
      { title: "Payroll", url: "/payroll", icon: Wallet },
      { title: "Leave", url: "/leave", icon: CalendarCheck },
    ],
  },
  {
    label: "Finance",
    icon: Wallet,
    section: OFFICE_SECTION,
    items: [
      { title: "Financial Dashboard", url: "/financial", icon: BarChart3 },
      { title: "Fees", url: "/fees", icon: Wallet },
      { title: "Fee Structures", url: "/fee-structures", icon: Layers },
      { title: "Expenses", url: "/expenses", icon: ReceiptText },
      { title: "Budgets", url: "/budgets", icon: PiggyBank },
      { title: "Vendors", url: "/vendors", icon: Building2 },
    ],
  },
  {
    label: "Fundraising",
    icon: Heart,
    section: OFFICE_SECTION,
    items: [
      { title: "Donations", url: "/donations", icon: Heart },
      { title: "Donors", url: "/donors", icon: Users },
      { title: "Certificates", url: "/donations/certificates", icon: Award },
    ],
  },
  {
    label: "Administration",
    icon: Settings,
    section: OFFICE_SECTION,
    items: [
      { title: "Settings", url: "/settings", icon: Settings },
      { title: "Users & Roles", url: "/users", icon: Briefcase },
      { title: "School Operations", url: "/operations", icon: ClipboardList },
      { title: "Reports & Export", url: "/reports", icon: BarChart3 },
      { title: "Audit Log", url: "/settings/audit-log", icon: FileText },
      { title: "Export Data", url: "/settings/export", icon: Download },
    ],
  },
  {
    label: "My Account",
    icon: UserCheck,
    section: ACCOUNT_SECTION,
    items: [
      { title: "Account & Security", url: "/profile", icon: ShieldCheck },
      { title: "Notifications", url: "/notifications/settings", icon: Bell },
      { title: "About", url: "/about", icon: Info },
    ],
  },
];

export const TEACHER_NAV: AdminNavEntry[] = [
  { title: "Dashboard", url: "/teacher/dashboard", icon: LayoutDashboard },
  {
    label: "My Teaching",
    icon: BookOpen,
    section: TEACHING_SECTION,
    items: [
      { title: "My Timetable", url: "/teacher/timetable", icon: CalendarDays },
      { title: "My Classes", url: "/teacher/classes", icon: BookOpen },
      { title: "Lesson Planner", url: "/teacher/planner", icon: ClipboardList },
      { title: "Courses", url: "/courses", icon: BookMarked },
      { title: "Classwork", url: "/classwork", icon: Layers },
      { title: "Homework", url: "/teacher/homework", icon: FileText },
      { title: "Flashcards", url: "/flashcards", icon: Layers },
    ],
  },
  {
    label: "Exams & Grades",
    icon: FileCheck,
    section: TEACHING_SECTION,
    items: [
      { title: "Exams", url: "/teacher/exams", icon: FileCheck },
      { title: "Gradebook", url: "/gradebook", icon: ClipboardList },
      { title: "GED Readiness", url: "/gradebook/ged-readiness", icon: GraduationCap },
      { title: "Class Performance", url: "/gradebook/reports", icon: BarChart3 },
      { title: "Placement tests", url: "/placement-results", icon: ClipboardCheck },
      { title: "Documents", url: "/documents", icon: FileText },
      { title: "Reports", url: "/teacher/reports", icon: BarChart3 },
    ],
  },
  {
    label: "Attendance",
    icon: UserCheck,
    section: TEACHING_SECTION,
    items: [
      { title: "Take Attendance", url: "/teacher/attendance", icon: UserCheck },
      { title: "Bulk Attendance", url: "/teacher/bulk-attendance", icon: CalendarDays },
      { title: "Daily Reports", url: "/attendance/reports", icon: CalendarCheck },
      { title: "Session Reports", url: "/attendance/session-reports", icon: CalendarDays },
      { title: "Analytics", url: "/analytics/attendance", icon: BarChart3 },
      { title: "Focus Monitor", url: "/focus-monitor", icon: ShieldAlert },
    ],
  },
  { label: "Learning Tools", icon: GraduationCap, section: TEACHING_SECTION, items: LEARNER_LEARNING_TOOL_ITEMS },
  {
    label: "Library & Videos",
    icon: Library,
    section: TEACHING_SECTION,
    items: [
      { title: "Teaching Resources", url: "/teacher/library", icon: Library },
      { title: "E-Library", url: "/elibrary", icon: Tablet },
      { title: "Reading Analytics", url: "/elibrary/analytics", icon: BarChart3 },
      { title: "Video Lessons", url: "/teacher/videos", icon: Video },
    ],
  },
  { title: "Games", url: "/games", icon: Gamepad2, section: TEACHING_SECTION },
  {
    label: "Student Life",
    icon: Sprout,
    section: STUDENTS_SECTION,
    items: [
      { title: "Participation", url: "/participation", icon: Sprout },
      { title: "Conduct", url: "/conduct", icon: ShieldAlert },
      { title: "Student Success", url: "/student-success", icon: HeartPulse },
    ],
  },
  { label: "Community", icon: MessageSquare, section: STUDENTS_SECTION, items: COMMUNITY_ITEMS },
  {
    label: "My Account",
    icon: UserSquare2,
    section: ACCOUNT_SECTION,
    items: [
      { title: "My Profile", url: "/teacher/profile", icon: UserSquare2 },
      { title: "My Payroll", url: "/my-payroll", icon: Wallet },
      { title: "Volunteer Documents", url: "/documents/volunteers", icon: FileText },
      { title: "Donation Certificates", url: "/documents/donation-certificates", icon: Award },
      { title: "Account & Security", url: "/profile", icon: ShieldCheck },
      { title: "Notifications", url: "/notifications/settings", icon: Bell },
      { title: "About", url: "/about", icon: Info },
    ],
  },
];

export const STUDENT_NAV: AdminNavEntry[] = [
  { title: "Dashboard", url: "/student/dashboard", icon: LayoutDashboard },
  {
    label: "My Learning",
    icon: GraduationCap,
    items: [
      { title: "My Timetable", url: "/timetable", icon: CalendarDays },
      { title: "My Courses", url: "/courses", icon: BookMarked },
      { title: "Classwork", url: "/classwork", icon: Layers },
      { title: "Homework", url: "/student/homework", icon: FileText },
      { title: "Flashcards", url: "/student/flashcards", icon: Layers },
    ],
  },
  {
    label: "Exams & Results",
    icon: FileCheck,
    items: [
      { title: "Exams", url: "/student/exams", icon: FileCheck },
      { title: "My Results", url: "/student/results", icon: GraduationCap },
      { title: "My Progress", url: "/student/grades", icon: ClipboardList },
      { title: "My Documents", url: "/student/documents", icon: FileText },
    ],
  },
  {
    label: "School Life",
    icon: Sprout,
    items: [
      { title: "My Attendance", url: "/student/attendance", icon: CalendarCheck },
      { title: "My Duties", url: "/student/duties", icon: ClipboardList },
      { title: "My Participation", url: "/student/participation", icon: Sprout },
      { title: "Duty Expenses", url: "/student/duty-expenses", icon: Wallet },
      { title: "My Fees", url: "/student/fees", icon: Wallet },
    ],
  },
  { label: "Learning Tools", icon: GraduationCap, items: LEARNER_LEARNING_TOOL_ITEMS },
  {
    label: "Library & Videos",
    icon: Library,
    items: [
      { title: "Library", url: "/student/library", icon: Library },
      { title: "E-Library", url: "/elibrary", icon: Tablet },
      { title: "Video Lessons", url: "/student/videos", icon: Video },
    ],
  },
  { title: "Games", url: "/games", icon: Gamepad2 },
  { label: "Community", icon: MessageSquare, items: COMMUNITY_ITEMS },
  {
    label: "My Account",
    icon: UserSquare2,
    items: [
      { title: "My Profile", url: "/student/profile", icon: UserSquare2 },
      { title: "Account & Security", url: "/profile", icon: ShieldCheck },
      { title: "Notifications", url: "/notifications/settings", icon: Bell },
      { title: "About", url: "/about", icon: Info },
    ],
  },
];

/** Roles with a grouped sidebar; everyone else gets the flat list. */
export const ROLE_NAV: Partial<Record<UserRole, AdminNavEntry[]>> = {
  ADMIN: ADMIN_NAV,
  TEACHER: TEACHER_NAV,
  STUDENT: STUDENT_NAV,
};

export const NAVIGATION_ITEMS: NavItem[] = [
  { title: "Student Council", url: "/council", icon: Users, roles: ["STAFF"] },
  { title: "Student Forum", url: "/student-forum", icon: MessagesSquare, roles: ["STAFF"] },
  { title: "Notifications", url: "/notifications/settings", icon: Bell, roles: ["STAFF", "ACCOUNTANT", "CASE_WORKER", "LIBRARIAN"] },
  // Admin / General Navigation
  {
    title: "Dashboard",
    url: "/dashboard",
    icon: LayoutDashboard,
    roles: ["ADMIN"],
  },
  {
    title: "Family inbox",
    url: "/family/inbox",
    icon: MessageSquare,
    roles: ["ADMIN", "STAFF"],
  },
  {
    title: "Timetable",
    url: "/timetable",
    icon: CalendarDays,
    roles: ["ADMIN"],
  },
  {
    title: "Announcements",
    url: "/announcements",
    icon: Megaphone,
    roles: ["ADMIN", "TEACHER", "STUDENT"],
  },
  {
    title: "Chat",
    url: "/chat",
    icon: MessageCircle,
    roles: ["ADMIN", "TEACHER", "STUDENT", "STAFF", "ACCOUNTANT", "CASE_WORKER", "LIBRARIAN"],
  },
  {
    title: "Social Space",
    url: "/social",
    icon: Sparkles,
    roles: ["ADMIN", "TEACHER", "STUDENT", "STAFF", "ACCOUNTANT", "CASE_WORKER", "LIBRARIAN"],
  },
  {
    title: "News",
    url: "/news",
    icon: Newspaper,
    roles: ["ADMIN", "TEACHER", "STUDENT", "STAFF", "ACCOUNTANT", "CASE_WORKER", "LIBRARIAN"],
  },
  {
    title: "Daily Quest",
    url: "/daily-quest",
    icon: Target,
    roles: ["TEACHER", "STUDENT"],
  },
  {
    title: "Learning Quest",
    url: "/games/language-quest",
    icon: Languages,
  },
  {
    title: "Game Time Controls",
    url: "/games/controls",
    icon: ShieldCheck,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "Games",
    url: "/games",
    icon: Gamepad2,
  },
  {
    title: "Sudoku",
    url: "/games/sudoku",
    icon: Grid3x3,
  },
  {
    title: "Word Trail",
    url: "/games/word-trail",
    icon: Map,
    roles: ["TEACHER", "STUDENT"],
  },
  {
    title: "Snake Game",
    url: "/games/snake",
    icon: Turtle,
  },
  {
    title: "Checkers",
    url: "/games/checkers",
    icon: Dice5,
  },
  {
    title: "Chess",
    url: "/games/chess",
    icon: Crown,
  },
  {
    title: "Pac-Man",
    url: "/games/pacman",
    icon: Ghost,
  },
  {
    title: "Evidence Detective",
    url: "/games/evidence-detective",
    icon: BookOpenCheck,
  },
  {
    title: "Word Connect",
    url: "/games/word-connect",
    icon: BookA,
  },
  {
    title: "Periodic Table",
    url: "/games/periodic-table",
    icon: Atom,
  },
  {
    title: "Dictionary",
    url: "/dictionary",
    icon: BookA,
  },
  {
    title: "Mon Language",
    url: "/mon-language",
    icon: BookOpenText,
  },
  {
    title: "Students",
    url: "/students",
    icon: Users,
    roles: ["ADMIN"],
  },
  {
    title: "Admissions",
    url: "/admissions",
    icon: UserPlus,
    roles: ["ADMIN", "STAFF"],
  },
  {
    title: "Placement tests",
    url: "/placement-results",
    icon: ClipboardCheck,
    roles: ["ADMIN", "STAFF"],
  },
  {
    title: "Teachers",
    url: "/teachers",
    icon: UserSquare2,
    roles: ["ADMIN"],
  },
  {
    title: "Classes",
    url: "/classes",
    icon: BookOpen,
    roles: ["ADMIN"],
  },
  {
    title: "Subjects",
    url: "/subjects",
    icon: BookOpen,
    roles: ["ADMIN"],
  },
  {
    title: "Daily Attendance",
    url: "/attendance/reports",
    icon: CalendarCheck,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "Session Attendance",
    url: "/attendance/session-reports",
    icon: CalendarDays,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "Attendance Analytics",
    url: "/analytics/attendance",
    icon: BarChart3,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "Focus Monitor",
    url: "/focus-monitor",
    icon: ShieldAlert,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "Exams",
    url: "/exams",
    icon: FileCheck,
    roles: ["ADMIN"],
  },
  {
    title: "Gradebook",
    url: "/gradebook",
    icon: ClipboardList,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "GED Readiness",
    url: "/gradebook/ged-readiness",
    icon: GraduationCap,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "Class Performance",
    url: "/gradebook/reports",
    icon: BarChart3,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "Documents",
    url: "/documents",
    icon: FileText,
    roles: ["ADMIN", "TEACHER"],
  },
  {
    title: "Volunteer Documents",
    url: "/documents/volunteers",
    icon: FileText,
    roles: ["ADMIN", "TEACHER", "STAFF", "ACCOUNTANT", "LIBRARIAN", "CASE_WORKER"],
  },
  {
    title: "Library",
    url: "/library",
    icon: Library,
    roles: ["ADMIN", "LIBRARIAN", "STAFF"],
  },
  {
    title: "E-Library",
    url: "/elibrary",
    icon: Tablet,
    roles: ["ADMIN", "LIBRARIAN", "TEACHER", "STUDENT"],
  },
  {
    title: "Reading Analytics",
    url: "/elibrary/analytics",
    icon: BarChart3,
    roles: ["ADMIN", "LIBRARIAN", "TEACHER"],
  },
  {
    title: "Video Lessons",
    url: "/videos",
    icon: Video,
    roles: ["ADMIN"],
  },
  {
    title: "Book Catalog",
    url: "/books",
    icon: BookMarked,
    roles: ["ADMIN", "LIBRARIAN"],
  },
  {
    title: "Fees",
    url: "/fees",
    icon: Wallet,
    roles: ["ADMIN", "ACCOUNTANT"],
  },
  {
    title: "Fee Structures",
    url: "/fee-structures",
    icon: Layers,
    roles: ["ADMIN", "ACCOUNTANT", "STAFF"],
  },
  {
    title: "Financial Dashboard",
    url: "/financial",
    icon: BarChart3,
    roles: ["ADMIN", "ACCOUNTANT", "STAFF"],
  },
  {
    title: "Expenses",
    url: "/expenses",
    icon: ReceiptText,
    roles: ["ADMIN", "ACCOUNTANT", "STAFF"],
  },
  {
    title: "Vendors",
    url: "/vendors",
    icon: Building2,
    roles: ["ADMIN", "ACCOUNTANT", "STAFF"],
  },
  {
    title: "Budgets",
    url: "/budgets",
    icon: PiggyBank,
    roles: ["ADMIN", "ACCOUNTANT", "STAFF"],
  },
  {
    title: "Donations",
    url: "/donations",
    icon: Heart,
    roles: ["ADMIN", "ACCOUNTANT", "STAFF"],
  },
  {
    title: "Donors",
    url: "/donors",
    icon: Heart,
    roles: ["ADMIN", "ACCOUNTANT", "STAFF"],
  },
  {
    title: "Donation Certificates",
    url: "/donations/certificates",
    icon: Award,
    roles: ["ADMIN", "ACCOUNTANT", "STAFF"],
  },
  {
    title: "Donation Certificates",
    url: "/documents/donation-certificates",
    icon: Award,
    roles: ["TEACHER", "LIBRARIAN", "CASE_WORKER"],
  },
  {
    title: "Student Duties",
    url: "/duties",
    icon: CalendarCheck,
    roles: ["ADMIN", "STAFF"],
  },
  {
    title: "Cases",
    url: "/cases",
    icon: AlertCircle,
    roles: ["ADMIN", "CASE_WORKER"],
  },
  {
    title: "Student Success",
    url: "/student-success",
    icon: HeartPulse,
    roles: ["ADMIN", "TEACHER", "CASE_WORKER"],
  },
  {
    title: "Conduct",
    url: "/conduct",
    icon: ShieldAlert,
    roles: ["ADMIN", "TEACHER", "CASE_WORKER", "STAFF"],
  },
  {
    title: "Participation",
    url: "/participation",
    icon: Sprout,
    roles: ["ADMIN", "TEACHER", "STAFF"],
  },
  {
    title: "Account & Security",
    url: "/profile",
    icon: ShieldAlert,
    roles: ["STAFF", "ACCOUNTANT", "CASE_WORKER", "LIBRARIAN"],
  },
  {
    title: "Operations",
    url: "/operations",
    icon: ClipboardList,
    roles: ["ADMIN"],
  },
  {
    title: "Staff",
    url: "/staff",
    icon: UserSquare2,
    roles: ["ADMIN"],
  },
  {
    title: "Payroll",
    url: "/payroll",
    icon: Wallet,
    roles: ["ADMIN", "ACCOUNTANT"],
  },
  {
    title: "My Payroll",
    url: "/my-payroll",
    icon: Wallet,
    roles: ["STAFF", "ACCOUNTANT", "CASE_WORKER", "LIBRARIAN"],
  },
  {
    title: "Leave",
    url: "/leave",
    icon: CalendarCheck,
    roles: ["ADMIN"],
  },
  {
    title: "Reports",
    url: "/reports",
    icon: BarChart3,
    roles: ["ADMIN"],
  },
  {
    title: "Users",
    url: "/users",
    icon: Briefcase,
    roles: ["ADMIN"],
  },
  {
    title: "Audit Log",
    url: "/settings/audit-log",
    icon: FileText,
    roles: ["ADMIN"],
  },
  {
    title: "Export Data",
    url: "/settings/export",
    icon: Download,
    roles: ["ADMIN"],
  },
  {
    title: "Settings",
    url: "/settings",
    icon: Settings,
    roles: ["ADMIN"],
  },
  
  // Teacher Portal
  {
    title: "Teacher Dashboard",
    url: "/teacher/dashboard",
    icon: LayoutDashboard,
    roles: ["TEACHER"],
  },
  {
    title: "My Classes",
    url: "/teacher/classes",
    icon: BookOpen,
    roles: ["TEACHER"],
  },
  {
    title: "Teacher Timetable",
    url: "/teacher/timetable",
    icon: CalendarDays,
    roles: ["TEACHER"],
  },
  {
    title: "Take Attendance",
    url: "/teacher/attendance",
    icon: UserCheck,
    roles: ["TEACHER"],
  },
  {
    title: "Bulk Attendance",
    url: "/teacher/bulk-attendance",
    icon: CalendarDays,
    roles: ["TEACHER"],
  },
  {
    title: "Teacher Exams",
    url: "/teacher/exams",
    icon: FileText,
    roles: ["TEACHER"],
  },
  {
    title: "Teaching Resources",
    url: "/teacher/library",
    icon: Library,
    roles: ["TEACHER"],
  },
  {
    title: "Video Lessons",
    url: "/teacher/videos",
    icon: Video,
    roles: ["TEACHER"],
  },
  {
    title: "Teacher Reports",
    url: "/teacher/reports",
    icon: BarChart3,
    roles: ["TEACHER"],
  },

  // Student Portal
  {
    title: "Student Dashboard",
    url: "/student/dashboard",
    icon: LayoutDashboard,
    roles: ["STUDENT"],
  },
  {
    title: "Student Attendance",
    url: "/student/attendance",
    icon: CalendarCheck,
    roles: ["STUDENT"],
  },
  {
    title: "Student Timetable",
    url: "/timetable",
    icon: CalendarDays,
    roles: ["STUDENT"],
  },
  {
    title: "Student Exams",
    url: "/student/exams",
    icon: FileCheck,
    roles: ["STUDENT"],
  },
  {
    title: "My Results",
    url: "/student/results",
    icon: GraduationCap,
    roles: ["STUDENT"],
  },
  {
    title: "My Progress",
    url: "/student/grades",
    icon: ClipboardList,
    roles: ["STUDENT"],
  },
  {
    title: "My Documents",
    url: "/student/documents",
    icon: FileText,
    roles: ["STUDENT"],
  },
  {
    title: "Student Fees",
    url: "/student/fees",
    icon: Wallet,
    roles: ["STUDENT"],
  },
  {
    title: "Student Library",
    url: "/student/library",
    icon: Library,
    roles: ["STUDENT"],
  },
  {
    title: "Video Lessons",
    url: "/student/videos",
    icon: Video,
    roles: ["STUDENT"],
  },

  // About — last item, visible to everyone
  {
    title: "About",
    url: "/about",
    icon: Info,
  },
];

const librarianOrder = ["/library", "/books", "/elibrary", "/elibrary/analytics"];

export function flatNavigation(role: UserRole) {
  const items = NAVIGATION_ITEMS.filter(item => !item.roles || item.roles.includes(role));
  if (role !== "LIBRARIAN") return items;
  const rank = (item: NavItem) => {
    const index = librarianOrder.indexOf(item.url);
    return index < 0 ? librarianOrder.length : index;
  };
  return items.sort((a, b) => rank(a) - rank(b));
}
