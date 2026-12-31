"use client";
import { Fragment, useEffect, useMemo, useState, useRef, type FocusEvent } from "react";
import Image from "next/image";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Search,
  ListFilter,
  Plus,
  Settings,
  UsersRound,
  Truck,
  LayoutGrid,
  LayoutDashboard,
  Clock3,
  DoorOpen,
  Package,
  Building2,
  Download,
  LogOut,
  ChevronRight,
  Copy,
  ClipboardPaste,
  Pencil,
  Trash2,
  AlertCircle,
  Check,
  Save,
  Layers,
  Camera,
  FileText,
  Sparkles,
  X,
  Menu,
} from "lucide-react";
import { readAll, supabase } from "@/lib/supabase";
import { HARDWARE_DOCUMENT_BUCKET } from "@/lib/hardware-component-documents";
import SettingCell from "./setting-cell";
import { hasCatalogDocuments, catalogBrandCategory, cutsheetMatchCategory, documentCategories } from "@/lib/cutsheets";
import { HardwareComponentBrand, HardwareComponentDocument, CutsheetMatch } from "./hardware-component-settings";
import { DeleteTargetDialog, DeletionCleanup } from "./delete-target";
import { cleanupDeletedFiles, pendingDeletionFiles } from "@/lib/deletion";
import { AccessManagement } from "./access-management";
import { canManageProduction, isWorkspaceRole, roleLabels, type WorkspaceRole } from "@/lib/access";
import { applyCatalogField, catalogColumns, catalogFieldValue, filterCatalogs, filterAndSortHardwareComponents, sortCatalogs, catalogCreatedDate, catalogBrandId, hardwareComponentFields, type CatalogField, type CatalogSort, type HardwareComponentFilters, type HardwareComponentSort } from "@/lib/catalog-settings";
import {
  Project,
  ProjectDocument,
  ProjectData,
  Contractor,
  Catalog,
  Row,
  Kind,
  stages,
  newProject,
  ProjectPhase,
  Vendor,
} from "@/lib/types";
import {
  activePhase,
  makeSplit,
  normalizeProject,
  persistActivePhase,
  selectPhase,
  resolvePhaseForOpening,
  replacePhaseRow,
} from "@/lib/phases";
import { resolveHardwareCatalog } from "@/lib/drawing-takeoff/workspace-catalog";
import { mergePhaseCandidateRows, phaseHasTakeoffData } from "@/lib/drawing-takeoff/phase-import";
import { applyHardwareGroupAliases, withUniqueHardwareGroups } from "@/lib/project-hardware-groups";
import { duplicateProject } from "@/lib/duplicate-project";
import { derive, hardwareReviewRows, phaseReviewCounts, phaseScheduleRows, same, str } from "@/lib/production";
import { Field, fields } from "@/lib/fields";
import { hardwareGroupLabel, hardwareGroupScopes, resolveHardwareGroupId, scopedHardwareGroup, splitHardwareGroup } from "@/lib/hardware-group-id";
import { scheduleColumns, type ScheduleColumn } from "@/lib/phase-schedule-columns";
import { HardwareVeHelp } from "./hardware-ve-help";
import { HardwareGroupSettings } from "./hardware-group-settings";
import { useHardwareGroupLibrary } from "./use-hardware-group-library";
import { StandardHardwareGroupSettings } from "./standard-hardware-group-settings";
import type { AddHardwareGroup } from "./hardware-group-picker";
import { PhaseHardwareGroups } from "./phase-hardware-groups";
import { addHardwareGroup, groupHardwareRows } from "@/lib/hardware-group-library";
import { Editor } from "./editor";
import { HardwareGroupOptions } from "./hardware-group-options";
import { canIssueCloseoutLetter, emptyCloseoutLetter } from "@/lib/contractor-documents";
import { CloseoutPacketBuilder } from "./closeout-packet-builder";
import { fulfillmentProgress, fulfillmentApplies, fulfillmentItemForStage, phaseInvoiceState, visibleFulfillmentStages } from "@/lib/fulfillment-progress";
import { PhaseCalendar } from "./phase-calendar";
import { OverflowActionsMenu, PhaseActionsMenu } from "./phase-actions-menu";
import { validScheduleEvent, type PhaseScheduleEvent } from "@/lib/phase-schedule";
import { ExtractionPromptSettings } from "./extraction-prompt-settings";
import { ProjectStatusSettings } from "./project-status-settings";
import { defaultProjectStatuses, projectStatusLabel, type ProjectStatus } from "@/lib/project-statuses";
import { fulfillmentFields, fulfillmentModes, isFulfillmentMode, projectFulfillment } from "@/lib/project-fulfillment";
import { DashboardActivity } from "./dashboard-activity";
import { InfiniteRecordTable } from "./infinite-record-table";
import { doorMaterialsForBrand } from "@/lib/catalog-settings";
import { InstallerPlanPages } from "./installer-plan-pages";
import type { InstallerPlanPage } from "@/lib/project-file-folders";
import { ProjectFiles } from "./project-files";
import { saveGeneratedProjectFile } from "@/lib/generated-project-file";
import { ProductionTracker } from "./production-tracker";
import { VendorDirectory } from "./vendor-directory";
import { InstallationEstimator } from "./installation-estimator";
import { ProductionSnapshot } from "./production-snapshot";
import { AnchorPackage } from "./anchor-package";
import { ElevationBuilder } from "./elevation-builder";
import { ContractorDocuments } from "./contractor-documents";
import { DoorProductionForms } from "./door-production-forms";
import { supplierFor } from "@/lib/vendors";
import { parseTable, csvCell } from "@/lib/tabular";
import { getProfileDisplayName, isValidAvatarFile } from "@/lib/profile";
import { settingsCategories, settingsCategoryFromSearch, settingsSectionUrl, standardHardwareGroupCategories, type SettingsCategory } from "@/lib/settings-sections";
import {
  compareProjects,
  matchesProjectColumns,
  projectFilterOptions,
  type ProjectColumnFilters,
  projectSortColumns,
  type ProjectSortColumnKey,
  type ProjectSortKey,
} from "@/lib/project-sorting";
const sections = [
  "Overview",
  "Wall Types",
  "Door Types",
  "Hardware",
  "Frames",
  "Doors",
  "Takeoff",
  "Production",
  "Schedule",
  "Documents",
  "Label printing",
];
const kindNames: Record<string, Kind> = {
  "Wall Types": "walls",
  "Door Types": "doorTypes",
  Hardware: "hardware",
};
const initials = (s: string) =>
  s
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
function Brand() {
  return (
    <div className="brand" aria-label="Fortified Doorworks">
      <Image
        className="brand-logo"
        src="/fortified-doorworks-logo.png"
        alt="Fortified Doorworks"
        width={612}
        height={422}
        priority
      />
    </div>
  );
}
function Login({ onReady }: { onReady: () => void }) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [mode, setMode] = useState("signin");
  return (
    <main className="login">
      <section>
        <Brand />
        <div className="login-copy">
          <span className="eyebrow">THE PRODUCTION WORKSPACE</span>
          <h1>
            Every opening.
            <br />
            Every detail.
          </h1>
          <p>
            From project takeoff to the last hardware package. One place to keep
            the shop moving.
          </p>
          <div className="login-line">
            <Layers /> Projects <span>/</span> Production <span>/</span>{" "}
            Delivery
          </div>
        </div>
        <small>Fortified Doorworks LLC · Logan, Utah</small>
      </section>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMessage("");
          try {
            const r =
              mode === "signup"
                ? await supabase.auth.signUp({
                    email,
                    password,
                    options: { emailRedirectTo: window.location.origin },
                  })
                : await supabase.auth.signInWithPassword({ email, password });
            if (r.error) throw r.error;
            if (r.data.session) onReady();
            else
              setMessage(
                "Check your email and click the confirmation link, then return here to sign in. If the confirmation opens an unavailable page, return here and try signing in; your email may already be confirmed.",
              );
          } catch (e) {
            setMessage(e instanceof Error ? e.message : "Sign-in failed.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="eyebrow">WELCOME TO THE WORKSPACE</span>
        <h2>{mode === "signup" ? "Create your account" : "Sign in"}</h2>
        <p>Access is limited to approved team members.</p>
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={
              mode === "signup" ? "new-password" : "current-password"
            }
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        <button className="button" disabled={busy}>
          {busy
            ? "Please wait…"
            : mode === "signup"
              ? "Create account"
              : "Sign in"}
          <ArrowUpRight size={16} />
        </button>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setMessage("");
          }}
        >
          {mode === "signin"
            ? "First time here? Create your account"
            : "Already registered? Sign in"}
        </button>
      </form>
    </main>
  );
}
export default function Workspace() {
  const router = useRouter();
  const pathname = usePathname();
  const routeParams = useParams<{ projectId?: string; phaseId?: string }>();
  const [ready, setReady] = useState(false),
    [loading, setLoading] = useState(true),
    [demo, setDemo] = useState(false),
    [email, setEmail] = useState("");
  const [profileName, setProfileName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profileAvatar, setProfileAvatar] = useState("");
  const [profileUserId, setProfileUserId] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("operator");
  const [accessApproved, setAccessApproved] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]),
    [contractors, setContractors] = useState<Contractor[]>([]),
    [catalogs, setCatalogs] = useState<Catalog[]>([]),
    [vendors, setVendors] = useState<Vendor[]>([]);
  const [active, setActive] = useState<Project | null>(null),
    [phaseDetail, setPhaseDetail] = useState(false),
    [view, setView] = useState("Dashboard"),
    [section, setSection] = useState("Overview"),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [substatusFilter, setSubstatusFilter] = useState("");
  const hardwareGroupLibrary = useHardwareGroupLibrary(view === "Settings" && !demo && accessApproved);
  const [projectColumnFilters, setProjectColumnFilters] = useState<ProjectColumnFilters>({});
  const [projectFiltersOpen, setProjectFiltersOpen] = useState(false);
  const [projectStatuses, setProjectStatuses] = useState(defaultProjectStatuses);
  const enabledStatuses = projectStatuses.filter((entry) => entry.enabled && !entry.parent_id);
  const defaultStatus = enabledStatuses.find((entry) => entry.id === "Planning")?.id || enabledStatuses[0]?.id || "";
  const statusLabel = (project: Project) => projectStatusLabel(project, projectStatuses);
  const activeRef = useRef<Project | null>(null);
  activeRef.current = active;
  const [projectSort, setProjectSort] = useState<{ key: ProjectSortKey; direction: "asc" | "desc" }>({ key: "updated_at", direction: "desc" });
  const [hardwareSort, setHardwareSort] = useState<{ key: string; direction: "asc" | "desc" }>({ key: "group", direction: "asc" });
  const [hardwareGroupViews, setHardwareGroupViews] = useState<Record<string, { collapsedByDefault: boolean; exceptions: Set<string> }>>({});
  const [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [edit, setEdit] = useState<{
      title: string;
      fields: Field[];
      initial: Row;
      save: (r: Row) => void;
      singleColumn?: boolean;
    } | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const savedToastTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(savedToastTimer.current), []);

  function showSavedToast() {
    window.clearTimeout(savedToastTimer.current);
    setSavedToast(true);
    savedToastTimer.current = window.setTimeout(() => setSavedToast(false), 2500);
  }

  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const [mobile, setMobile] = useState(false),
    [tableQuery, setTableQuery] = useState(""),
    [cat, setCat] = useState<SettingsCategory>("Door brands");
  const groupCategorySettings = cat === standardHardwareGroupCategories;
  const groupSettings = cat === "Hardware Groups" || cat === "Standard Hardware Groups";
  const catalogAddLabel = groupCategorySettings ? "Add category" : cat === "Anchors" ? "Add anchor" : cat === "Mounting Methods" ? "Add mounting method" : "";
  const [standardSaving, setStandardSaving] = useState(false);
  const [showDeletedFrames, setShowDeletedFrames] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogSort, setCatalogSort] = useState<CatalogSort>("value");
  const [hardwareFilters, setHardwareFilters] = useState<HardwareComponentFilters>({});
  const [hardwareColumnSort, setHardwareColumnSort] = useState<HardwareComponentSort>({ column: "Value", direction: "ascending" });
  const isHardwareSettings = cat === "Hardware components";
  const catalogValueLabel = groupCategorySettings ? "Category name" : isHardwareSettings ? "Part Number" : cat + " value";
  const hasHardwareFilters = Object.values(hardwareFilters).some((term) => term.trim());
  const settingsColumns = catalogColumns(cat);
  const settingsBrandCategory = catalogBrandCategory(cat);
  const settingsMatchCategory = cutsheetMatchCategory(cat);
  const settingsBrands = catalogs.filter((row) => row.category === settingsBrandCategory);
  const settingsMatchOptions = catalogs.filter((row) => row.category === settingsMatchCategory).map((row) => row.value);
  const matchingCatalogs = filterCatalogs(catalogs, cat, hasCatalogDocuments(cat) ? catalogQuery : "");
  const visibleCatalogs = isHardwareSettings
    ? filterAndSortHardwareComponents(matchingCatalogs, settingsBrands, hardwareFilters, hardwareColumnSort)
    : sortCatalogs(matchingCatalogs, groupCategorySettings ? "value" : catalogSort);
  function updateCatalog(row: Pick<Catalog, "id"> & Partial<Catalog>) {
    setCatalogs((rows) => rows.map((existing) => existing.id === row.id ? { ...existing, ...row } : existing));
  }
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, Row>>({});
  const [labelKind, setLabelKind] = useState("Doors"),
    [selected, setSelected] = useState<string[]>([]),
    [labelMode, setLabelMode] = useState("all");
  const [splitOpen, setSplitOpen] = useState(false),
    [splitFirstName, setSplitFirstName] = useState(""),
    [splitSecondName, setSplitSecondName] = useState(""),
    [splitSecondIds, setSplitSecondIds] = useState<string[]>([]);
  const [duplicateConfirmationOpen, setDuplicateConfirmationOpen] =
    useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ project: Project; phase?: ProjectPhase } | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deletionRevision, setDeletionRevision] = useState(0);
  const [scannedItem, setScannedItem] = useState("");
  const [scannedKind, setScannedKind] = useState("");
  const operation = useRef(false);
  const scanOpened = useRef("");
  const autosaveBlocked = useRef<Project | null>(null);
  const syncedProjectRoute = useRef("");
  const profileReturnPath = useRef("/");
  async function load() {
    setLoading(true);
    setError("");
    try {
      if (
        process.env.NODE_ENV === "development" &&
        new URLSearchParams(location.search).has("preview")
      ) {
        const r = await fetch("/api/local-preview");
        const data = await r.json();
        setProjects(data.projects);
        setContractors(data.contractors);
        setCatalogs(data.catalogs);
        setVendors([]);
        setDemo(true);
        setAccessApproved(true);
        setEmail("Local preview");
        setProfileName("Local preview");
        setAccountName("Local preview");
        setProfileEmail("");
        setReady(true);
        return;
      }
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) {
        setReady(false);
        return;
      }
      setEmail(user.email || "");
      setProfileEmail(user.email || "");
      setProfileUserId(user.id);
      setProfileAvatar(
        typeof user.user_metadata?.avatar_url === "string"
          ? user.user_metadata.avatar_url
          : "",
      );
      const member = await supabase
        .from("workspace_members")
        .select("email,role,display_name")
        .eq("email", (user.email || "").toLowerCase())
        .maybeSingle();
      if (member.error) throw member.error;
      if (!member.data || !isWorkspaceRole(member.data.role)) {
        setAccessApproved(false);
        setReady(true);
        throw new Error(
          "Your account is signed in but has not been approved for this workspace. Ask the workspace owner to add your email.",
        );
      }
      setRole(member.data.role);
      setAccessApproved(true);
      const displayName = getProfileDisplayName(
        user.user_metadata?.full_name || user.user_metadata?.name,
        member.data.display_name,
        user.email || "",
      );
      setProfileName(displayName);
      setAccountName(displayName);
      const all = await Promise.all([
        readAll("projects", "id"),
        readAll("contractors", "id"),
        readAll("catalogs", "id"),
        readAll("vendors", "name"),
        readAll("project_statuses", "name"),
      ]);
      for (const r of all) if (r.error) throw r.error;
      setProjects(
        ((all[0].data as Project[]) || [])
          .map(normalizeProject)
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
      );
      setContractors(
        ((all[1].data as Contractor[]) || []).sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      setCatalogs(
        ((all[2].data as Catalog[]) || []).sort((a, b) =>
          a.value.localeCompare(b.value),
        ),
      );
      setVendors(
        ((all[3].data as Vendor[]) || []).sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      setProjectStatuses(all[4].data as ProjectStatus[]);
      setReady(true);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : str((e as { message?: string }).message) ||
              "Unable to load workspace.",
      );
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const syncSettingsCategory = () => setCat(settingsCategoryFromSearch(window.location.search));
    syncSettingsCategory();
    window.addEventListener("popstate", syncSettingsCategory);
    return () => window.removeEventListener("popstate", syncSettingsCategory);
  }, []);
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!ready || demo) return;
    let cancelled = false;
    async function checkAccess() {
      const { data: { user } } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!user) { setReady(false); setAccessApproved(false); return; }
      const result = await supabase.from("workspace_members").select("role")
        .eq("email", (user.email || "").toLowerCase()).maybeSingle();
      if (cancelled || result.error) return;
      if (!result.data || !isWorkspaceRole(result.data.role)) {
        setAccessApproved(false); setProjects([]); setActive(null);
        setContractors([]); setCatalogs([]); setVendors([]);
        setError("Your workspace access has been revoked. Contact a Global Admin.");
      } else { setRole(result.data.role); }
    }
    const interval = window.setInterval(() => void checkAccess(), 60_000);
    const focus = () => void checkAccess();
    window.addEventListener("focus", focus);
    return () => { cancelled = true; window.clearInterval(interval); window.removeEventListener("focus", focus); };
  }, [ready, demo]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty]);
  useEffect(() => {
    if (!ready || demo) return;
    let alive = true;
    const refreshVendors = async () => {
      const { data } = await supabase.from("vendors").select("*").order("name");
      if (alive && data) setVendors(data as Vendor[]);
    };
    const timer = window.setInterval(() => void refreshVendors(), 15_000);
    window.addEventListener("focus", refreshVendors);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVendors);
    };
  }, [ready, demo]);
  const derived = useMemo(
    () => (active ? derive(active.data, catalogs) : null),
    [active, catalogs],
  );
  const fulfillmentMode = active ? projectFulfillment(active.data) : undefined;
  const productionStages = fulfillmentMode ? visibleFulfillmentStages(fulfillmentMode) : [...stages];
  const billing = active ? phaseInvoiceState(active.data, fulfillmentMode) : "Pending fulfillment";
  const billingReady = useMemo(() => projects.filter((project) => project.status !== "Archived").flatMap((project) => (project.data.phases || [])
    .filter((phase) => phaseInvoiceState(phase.data, projectFulfillment(project.data)) === "Ready to invoice")
    .map((phase) => ({ project, phase }))), [projects]);
  const modeProgress = active && fulfillmentMode ? fulfillmentProgress([activePhase(active.data)], fulfillmentMode) : [];
  const milestoneTotal = modeProgress.reduce((sum, row) => sum + row.total, 0);
  const productionProgress = fulfillmentMode
    ? (milestoneTotal ? Math.round(100 * modeProgress.reduce((sum, row) => sum + row.count, 0) / milestoneTotal) : 0)
    : (derived?.progress || 0);

  const scheduleRows = useMemo(
    () => active && phaseDetail ? phaseScheduleRows(active.data, catalogs) : null,
    [active, phaseDetail, catalogs],
  );
  const groupScopes = useMemo(() => active
    ? hardwareGroupScopes(active.data, active.name, activePhase(active.data).name)
    : [], [active]);
  const knownHardwareGroups = useMemo(() => active
    ? [...active.data.hardware, ...active.data.openings].map(row => str(row.group))
    : [], [active]);
  const reviewCounts = useMemo(() => active ? phaseReviewCounts(active.data) : null, [active]);
  const summaries = useMemo(
    () =>
      projects.map((p) => {
        const phases = p.data.phases?.length
          ? p.data.phases
          : [{ id: p.data.activePhaseId || "legacy", name: "Phase 1", createdAt: p.updated_at, data: p.data }];
        const phaseData = phases.map((phase) => ({
          content: phase.data,
          computed: derive(phase.data),
        }));
        const totalStages = phaseData.reduce(
          (sum, phase) =>
            sum +
            phase.computed.frames.length * stages.length,
          0,
        );
        const completedStages = phaseData.reduce(
          (sum, phase) =>
            sum +
            phase.computed.frames.reduce(
              (count, opening) =>
                count +
                stages.filter(
                  (stage) => phase.content.milestones[opening.id]?.[stage],
                ).length,
              0,
            ),
          0,
        );
        return {
          ...p,
          computed: {
            frames: phaseData.flatMap((phase) => phase.computed.frames),
            progress: totalStages
              ? Math.round((completedStages / totalStages) * 100)
              : 0,
            phaseCount: phases.length,
          },
        };
      }),
    [projects],
  );
  const contractorNames = useMemo(
    () => new Map(contractors.map((contractor) => [contractor.id, contractor.name])),
    [contractors],
  );
  const projectFilterCount = Object.values(projectColumnFilters).filter(Boolean).length
    + Number(Boolean(filter)) + Number(Boolean(substatusFilter));
  const visible = summaries.filter(
    (p) =>
      (filter ? p.status === filter : p.status !== "Archived") &&
      (!substatusFilter || p.substatus_id === substatusFilter) &&
      matchesProjectColumns(p, projectColumnFilters, contractorNames) &&
      [
        p.name,
        p.building,
        p.pm,
        p.jobsite,
        p.contractor_id ? contractorNames.get(p.contractor_id) : undefined,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  ).sort((a, b) =>
    compareProjects(
      projectSort.key === "status" ? { ...a, status: statusLabel(a) } : a,
      projectSort.key === "status" ? { ...b, status: statusLabel(b) } : b,
      projectSort.key, projectSort.direction, contractorNames,
    ),
  );
  function sortProjects(key: ProjectSortColumnKey) {
    setProjectSort((current) => ({ key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc" }));
  }
  function projectColumn(label: string, key: ProjectSortColumnKey) {
    return <button type="button" className="project-sort" onClick={() => sortProjects(key)} aria-label={`Sort by ${label}`}>
      {label}<span aria-hidden="true">{projectSort.key === key ? (projectSort.direction === "asc" ? "↑" : "↓") : "↕"}</span>
    </button>;
  }
  function message(e: unknown) {
    return e instanceof Error
      ? e.message
      : str((e as { message?: string })?.message) || "Something went wrong.";
  }
  function update(p: Project) {
    setActive(p);
    autosaveBlocked.current = null;
    setDirty(true);
    setNotice("");
  }
  function updateData(data: ProjectData) {
    if (active) update({ ...active, data: persistActivePhase(data, active.name, active.building) });
  }
  async function refreshExtractedProject(projectId: string, phaseId?: string) {
    const before = activeRef.current;
    if (dirtyRef.current || !before || before.id !== projectId) return;
    const { data: fresh, error: refreshError } = await supabase.from("projects").select("*").eq("id", projectId).single();
    if (refreshError) throw refreshError;
    if (dirtyRef.current || activeRef.current !== before) return;
    const updatedCatalogs = await readAll("catalogs", "id");
    if (!updatedCatalogs.error) setCatalogs(updatedCatalogs.data as Catalog[]);
    if (dirtyRef.current || activeRef.current !== before) return;
    const normalized = normalizeProject(fresh as Project);
    setProjects(items => items.map(item => item.id === projectId ? normalized : item));
    setActive(phaseId ? selectPhase(normalized, phaseId) : normalized);
  }
  async function addLibraryGroupToPhase(phaseId: string, ...[template, groupId, openingId]: Parameters<AddHardwareGroup>) {
    const project = activeRef.current;
    if (!project || operation.current) throw new Error("Wait for the current save to finish, then try again.");
    const data = persistActivePhase(project.data);
    const phase = data.phases?.find(item => item.id === phaseId);
    if (!phase) throw new Error("The selected phase is no longer available.");
    const updated = addHardwareGroup(phase.data, template, groupId, openingId);
    if (updated === phase.data) return;
    const assignedGroup = updated.openings.find(row => row.id === openingId)?.group
      ?? updated.hardware[phase.data.hardware.length]?.group;
    if (assignedGroup && data.phases?.some(item => item.id !== phaseId &&
      [...item.data.hardware, ...item.data.openings].some(row => same(row.group, assignedGroup)))) {
      throw new Error(`Hardware group ID ${assignedGroup} is already used in another phase. Enter a different ID.`);
    }
    const next = { ...project, data: withUniqueHardwareGroups({
      ...data,
      ...(data.activePhaseId === phaseId ? updated : {}),
      phases: data.phases?.map(item => item.id === phaseId ? { ...item, data: updated } : item),
    }, { projectName: project.name, projectBuilding: project.building, editedPhaseId: phaseId }) };
    update(next);
    if (!await saveProject(next)) throw new Error("The group could not be saved. Resolve the project’s save error and retry.");
  }
  async function markCandidateReviewed(kind: Kind, row: Row) {
    if (!active || row.reviewState !== "ai-draft") return;
    const data = persistActivePhase(active.data);
    const currentPhase = activePhase(data);
    const phases = (data.phases || []).map((phase) => phase.id === currentPhase.id ? {
      ...phase,
      data: { ...phase.data, [kind]: phase.data[kind].map((item) => item.id === row.id ? { ...item, reviewState: "human-reviewed" } : item) },
    } : phase);
    const next = { ...active, data: { ...data, ...(phases.find((phase) => phase.id === currentPhase.id)?.data || {}), phases } };
    update(next);
    await saveProject(next);
  }
  function openProfile() {
    if (pathname !== "/profile") profileReturnPath.current = pathname || "/";
    setProfileName(accountName || getProfileDisplayName(null, null, email));
    setProfileEmail(email);
    setView("Profile");
    setMobile(false);
    setProfileMessage("");
    setProfileError("");
    router.push("/profile");
  }
  function closeProfile() {
    const returnPath = profileReturnPath.current || "/";
    setView(
      returnPath.startsWith("/projects")
        ? "Projects"
        : returnPath === "/contractors"
          ? "Contractors"
          : returnPath === "/access"
            ? "Access"
            : returnPath === "/vendors"
              ? "Vendors"
              : returnPath === "/settings"
                ? "Settings"
                : "Dashboard",
    );
    router.push(returnPath);
  }
  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = profileName.trim();
    const nextEmail = profileEmail.trim().toLowerCase();
    if (!nextName || !nextEmail) {
      setProfileError("Enter your name and email address.");
      return;
    }
    setProfileSaving(true);
    setProfileError("");
    setProfileMessage("");
    try {
      const { data, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!data.user) throw new Error("Sign in again to update your profile.");
      const { error: nameError } = await supabase.auth.updateUser({
        data: { ...data.user.user_metadata, full_name: nextName },
      });
      if (nameError) throw nameError;
      setProfileName(nextName);
      setAccountName(nextName);

      if (nextEmail !== (data.user.email || "").toLowerCase()) {
        const { error: emailError } = await supabase.auth.updateUser({
          email: nextEmail,
        });
        if (emailError)
          throw new Error(
            `Your name was saved, but the email update failed: ${emailError.message}`,
          );
        setProfileMessage(
          `Your name was saved. Confirm the link sent to ${nextEmail} to finish changing your email.`,
        );
      } else {
        setProfileMessage("Your profile was saved.");
      }
    } catch (error) {
      setProfileError(message(error));
    } finally {
      setProfileSaving(false);
    }
  }
  async function uploadProfileAvatar(file: File | undefined) {
    if (!file) return;
    if (!isValidAvatarFile(file)) {
      setProfileError("Choose a JPEG, PNG, or WebP image under 2 MB.");
      return;
    }
    if (!profileUserId || demo) {
      setProfileError("Profile pictures are unavailable in local preview.");
      return;
    }
    setAvatarBusy(true);
    setProfileError("");
    setProfileMessage("");
    try {
      const path = `${profileUserId}/avatar`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, file, {
          cacheControl: "60",
          contentType: file.type,
          upsert: true,
        });
      if (uploadError) throw uploadError;
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!userData.user)
        throw new Error("Sign in again to update your profile picture.");
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const avatarUrl = `${data.publicUrl}?v=${Date.now()}`;
      const { error: metadataError } = await supabase.auth.updateUser({
        data: { ...userData.user.user_metadata, avatar_url: avatarUrl },
      });
      if (metadataError) throw metadataError;
      setProfileAvatar(avatarUrl);
      setProfileMessage("Your profile picture was updated.");
    } catch (error) {
      setProfileError(message(error));
    } finally {
      setAvatarBusy(false);
    }
  }
  async function removeProfileAvatar() {
    if (!profileUserId || demo) return;
    setAvatarBusy(true);
    setProfileError("");
    setProfileMessage("");
    try {
      const { data, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!data.user)
        throw new Error("Sign in again to update your profile picture.");
      const { error: metadataError } = await supabase.auth.updateUser({
        data: { ...data.user.user_metadata, avatar_url: "" },
      });
      if (metadataError) throw metadataError;
      setProfileAvatar("");
      const { error: removeError } = await supabase.storage
        .from("avatars")
        .remove([`${profileUserId}/avatar`]);
      if (removeError) throw removeError;
      setProfileMessage("Your profile picture was removed.");
    } catch (error) {
      setProfileError(message(error));
    } finally {
      setAvatarBusy(false);
    }
  }
  async function signOut() {
    if (dirty && phaseDetail) {
      if (busy) { setNotice("Saving is still in progress. Wait a moment, then sign out."); return; }
      if (!(await saveProject(activeRef.current))) return;
    } else if (dirty && !confirm("Discard unsaved changes and sign out?")) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setProfileError(message(signOutError));
      return;
    }
    setReady(false);
    setActive(null);
    setProjects([]);
    setProfileUserId("");
    setView("Dashboard");
    router.push("/");
  }
  async function navigate(v: string) {
    if (dirty && phaseDetail) {
      if (busy) { setNotice("Saving is still in progress. Wait a moment, then navigate."); return; }
      if (!(await saveProject(activeRef.current))) return;
    } else if (dirty && !confirm("Discard your unsaved project changes?")) return;
    setActive(null);
    setDirty(false);
    setView(v);
    setMobile(false);
    setError("");
    router.push(v === "Dashboard" ? "/" : `/${v.toLowerCase()}`);
  }
  function open(p: Project) {
    router.push(`/projects/${p.id}`);
    setActive(structuredClone(normalizeProject(p)));
    setPhaseDetail(false);
    setDirty(false);
    setSection("Overview");
    setTableQuery("");
    setSelected([]);
    setNotice("");
    setError("");
    setMobile(false);
  }
  useEffect(() => {
    if (pathname === "/profile") {
      setView("Profile");
      return;
    }
    if (pathname === "/") setView("Dashboard");
    if (pathname === "/projects") setView("Projects");
    if (pathname === "/calendar") setView("Calendar");
    if (pathname === "/settings") setView("Settings");
    if (pathname === "/access") { setView("Access"); setActive(null); }
    if (pathname === "/vendors") setView("Vendors");
    if (pathname === "/contractors") setView("Contractors");
    if (!ready || !projects.length || !routeParams?.projectId) return;
    const project = projects.find((item) => item.id === routeParams.projectId);
    if (!project) return;
    const normalized = normalizeProject(project);
    setActive((current) => current?.id === project.id ? current : structuredClone(normalized));
    setView("Projects");
    const routeKey = `${project.id}:${routeParams.phaseId || ""}`;
    if (syncedProjectRoute.current !== routeKey && dirty && phaseDetail) {
      if (!busy) void saveProject(activeRef.current);
      return;
    }
    if (syncedProjectRoute.current !== routeKey) {
      syncedProjectRoute.current = routeKey;
      setDirty(false);
      setSection("Overview");
    }
    const routePhase = normalized.data.phases?.find((item) => item.id === routeParams.phaseId);
    setPhaseDetail(Boolean(routePhase));
    if (routeParams.phaseId) {
      if (routePhase) setActive((current) => {
        const source = current?.id === project.id ? current : normalized;
        return source.data.activePhaseId === routePhase.id ? source : selectPhase(source, routePhase.id);
      });
    }
  }, [ready, projects, pathname, routeParams?.projectId, routeParams?.phaseId, dirty, busy, phaseDetail]);
  useEffect(() => {
    if (!ready || !projects.length) return;
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get("project");
    const phaseId = params.get("phase");
    const itemId = params.get("item");
    const kind = params.get("kind") || "Doors";
    if (!projectId || !phaseId || (!itemId && kind !== "Anchors")) return;
    const token = `${projectId}:${phaseId}:${itemId || kind}`;
    if (scanOpened.current === token) return;
    const project = projects.find((item) => item.id === projectId);
    if (!project) return;
    const normalized = normalizeProject(project);
    const resolvedPhaseId = kind === "Anchors"
      ? normalized.data.phases?.some((phase) => phase.id === phaseId) ? phaseId : null
      : resolvePhaseForOpening(normalized.data, phaseId, itemId || "");
    if (!resolvedPhaseId) return;
    scanOpened.current = token;
    setActive(selectPhase(normalized, resolvedPhaseId));
    setPhaseDetail(true);
    setDirty(false);
    setSection("Production");
    setScannedItem(kind === "Anchors" ? "" : itemId || "");
    setScannedKind(kind);
    setSelected([]);
    const resolvedName = normalized.data.phases?.find((phase) => phase.id === resolvedPhaseId)?.name;
    setNotice(kind === "Anchors"
      ? `Anchor package label opened${resolvedName ? ` for ${resolvedName}` : ""}. Review the phase anchor takeoff and stage this package with its frames.`
      : `${resolvedPhaseId === phaseId ? "QR label" : "Older QR label"} opened for ${itemId}${resolvedName ? ` in ${resolvedName}` : ""}. Choose the production or fulfillment action below.`);
    setError("");
    if (itemId && ["Frames", "Doors", "Hardware"].includes(kind)) {
      const productionParams = new URLSearchParams({
        project: projectId,
        phase: resolvedPhaseId,
        item: itemId,
        kind,
      });
      router.replace(`/production?${productionParams.toString()}`);
    }
  }, [ready, projects]);
  async function switchPhase(id: string) {
    const current = activeRef.current;
    if (!current) return;
    if (id === current.data.activePhaseId && phaseDetail) return;
    if (dirty) {
      if (busy) { setNotice("Saving is still in progress. Wait a moment, then switch phases."); return; }
      if (!(await saveProject(current))) return;
    }
    const latest = activeRef.current;
    if (!latest) return;
    setActive(selectPhase(latest, id));
    setDirty(false);
    setPhaseDetail(true);
    setSection("Overview");
    setSelected([]);
    router.push(`/projects/${latest.id}/phases/${id}`);
  }
  function createPhase() {
    if (!active) return;
    const name = window.prompt("Name this phase", `Phase ${(active.data.phases || []).length + 1}`)?.trim();
    if (!name) return;
    if ((active.data.phases || []).some((phase) => phase.name.toLowerCase() === name.toLowerCase())) {
      setError("Choose a phase name that is not already in use.");
      return;
    }
    const blank = newProject().data.phases![0].data;
    const phase: ProjectPhase = { id: crypto.randomUUID(), name, createdAt: new Date().toISOString(), data: structuredClone(blank) };
    const next = { ...active, data: { ...active.data, phases: [...(active.data.phases || []), phase] } };
    update(next);
    setError("");
  }
  function renamePhase(phase: ProjectPhase) {
    if (!active) return;
    const name = window.prompt("Rename phase", phase.name)?.trim();
    if (!name || name === phase.name) return;
    if ((active.data.phases || []).some((item) => item.id !== phase.id && item.name.toLowerCase() === name.toLowerCase())) {
      setError("Choose a phase name that is not already in use.");
      return;
    }
    update({ ...active, data: { ...active.data, phases: (active.data.phases || []).map((item) => item.id === phase.id ? { ...item, name } : item) } });
    setError("");
  }
  function completeScannedStep() {
    if (!active || !scannedItem || !derived) return;
    const opening = derived.frames.find((row) => row.id === scannedItem);
    if (!opening) {
      setNotice("This QR code points to an item that is not in the selected phase. Check that you scanned the label for this phase.");
      return;
    }
    const kindStages =
      scannedKind === "Frames"
        ? stages.slice(0, 3)
        : scannedKind === "Doors"
          ? stages.slice(3, 6)
          : stages.slice(6);
    const next = kindStages.find(
      (stage) => !active.data.milestones[opening.id]?.[stage],
    );
    if (!next) {
      setNotice(`${opening.name} has all production and fulfillment milestones recorded.`);
      return;
    }
    updateData({
      ...active.data,
      milestones: {
        ...active.data.milestones,
        [opening.id]: {
          ...active.data.milestones[opening.id],
          [next]: new Date().toLocaleDateString("en-CA"),
        },
      },
    });
    setNotice(`${opening.name}: recorded “${next}” for ${email || "this team member"}. Saving automatically…`);
  }
  function recordWorkMilestone(openingId: string, stage: string) {
    if (!active) return;
    updateData({
      ...active.data,
      milestones: {
        ...active.data.milestones,
        [openingId]: {
          ...active.data.milestones[openingId],
          [stage]: new Date().toLocaleDateString("en-CA"),
        },
      },
    });
  }
  function beginPhaseSplit() {
    if (!active) return;
    const current = activePhase(active.data);
    setSplitFirstName(current.name + " A");
    setSplitSecondName(current.name + " B");
    setSplitSecondIds([]);
    setSplitOpen(true);
    setError("");
  }
  async function confirmPhaseSplit() {
    if (!active) return;
    try {
      const next = makeSplit(
        active,
        splitFirstName,
        splitSecondName,
        splitSecondIds,
      );
      setActive(next);
      setPhaseDetail(true);
      setDirty(true);
      setSplitOpen(false);
      setSection("Overview");
      setSelected([]);
      setNotice("");
      await saveProject(next);
    } catch (e) {
      setError(message(e));
    }
  }
  async function saveProject(projectToSave = active, activeAtStart = projectToSave): Promise<boolean> {
    if (!projectToSave || operation.current) return false;
    operation.current = true;
    setBusy(true);
    setError("");
    try {
      const draft = {
        ...projectToSave,
        data: persistActivePhase(projectToSave.data, projectToSave.name, projectToSave.building),
      };
      let saved: Project;
      if (demo)
        saved = {
          ...draft,
          version: draft.version + 1,
          updated_at: new Date().toISOString(),
        };
      else {
        const { id, version } = draft;
        // `active` can come from a project-list summary, which adds a derived
        // `computed` field. Send only columns that exist on public.projects.
        const payload = {
          name: draft.name,
          building: draft.building,
          contractor_id: draft.contractor_id,
          start_date: draft.start_date,
          pm: draft.pm,
          jobsite: draft.jobsite,
          scope: draft.scope,
          cuts: draft.cuts,
          status: draft.status,
          substatus_id: draft.substatus_id ?? null,
          source_id: draft.source_id,
          data: draft.data,
        };
        const r = await supabase
          .from("projects")
          .update(payload)
          .eq("id", id)
          .eq("version", version)
          .select()
          .maybeSingle();
        if (r.error) throw r.error;
        if (!r.data)
          throw new Error(
            "This project changed in another session. Your edits are still here. Export a JSON backup, then reload to reconcile the changes.",
          );
        saved = r.data;
      }
      setProjects((ps) => ps.map((p) => (p.id === saved.id ? saved : p)));
      const current = activeRef.current;
      autosaveBlocked.current = null;
      if (current?.id === saved.id) {
        if (current !== activeAtStart) {
          setActive({ ...current, version: saved.version, updated_at: saved.updated_at });
          setDirty(true);
        } else {
          setActive(saved);
          setDirty(false);
          setNotice("");
          showSavedToast();
        }
      }
      return true;
    } catch (e) {
      autosaveBlocked.current = activeAtStart;
      window.clearTimeout(savedToastTimer.current);
      setSavedToast(false);
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
      operation.current = false;
    }
  }
  useEffect(() => {
    if (!phaseDetail || !active || !dirty || busy || autosaveBlocked.current === active) return;
    const projectToSave = active;
    const timer = window.setTimeout(() => {
      void saveProject(projectToSave);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [active, phaseDetail, dirty, busy]);
  async function saveGridCell(kind: Kind, row: Row, columnKey: string, rawValue: string | boolean) {
    if (!active || busy) return;
    const original = active.data[kind].find((item) => item.id === row.id);
    if (!original) return;
    const field = fields(kind, active.data, catalogs, vendors).find((candidate) => candidate.key === columnKey);
    const choices = kind === "doorTypes" && columnKey === "material"
      ? doorMaterialsForBrand(catalogs, str(original.brand))
      : field?.options;
    let value: Row[string] = rawValue;
    if (field?.type === "number") {
      value = rawValue === "" ? "" : Number(rawValue);
      if (value !== "" && (!Number.isFinite(value) || Number(value) < 0)) {
        setError(`${field.label} must be a non-negative number.`);
        return;
      }
    } else if (typeof rawValue === "string") value = rawValue.trim();
    if (kind === "hardware" && columnKey === "group") {
      try {
        value = resolveHardwareGroupId(str(value), knownHardwareGroups, groupScopes, str(original.group));
      } catch (error) {
        setError(message(error));
        return;
      }
    }
    if (field?.required && !String(value).trim()) {
      setError(`${field.label} is required.`);
      return;
    }
    if (field && (choices?.length || field.catalogOnly) && value && !choices?.includes(String(value))) {
      setError(`Choose an existing ${field.label.toLowerCase()}, or add it in Settings first.`);
      return;
    }
    if (kind !== "hardware" && columnKey === "name" && active.data[kind].some((item) => item.id !== row.id && str(item.name).toLowerCase() === String(value).toLowerCase())) {
      setError("That name is already used in this project.");
      return;
    }
    const nextRow: Row = { ...original, [columnKey]: value };
    if (kind === "openings" && columnKey === "fire") nextRow.fireRating = value;
    if (kind === "hardware" && ["veSelected", "veBrand", "veComponent"].includes(columnKey) && nextRow.veSelected && (!nextRow.veBrand || !nextRow.veComponent)) {
      setError("Choose both an alternate brand and component before using alternate hardware.");
      return;
    }
    const next = { ...active, data: persistActivePhase(replacePhaseRow(active.data, kind, original, nextRow), active.name, active.building) };
    activeRef.current = next;
    setError("");
    update(next);
    await saveProject(next);
  }
  const projectFields: Field[] = [
    { key: "name", label: "Project Name", required: true },
    { key: "building", label: "Building / master project" },
    {
      key: "contractor_id",
      label: "Contractor",
      options: contractors.map((c) => c.name),
    },
    { key: "start_date", label: "Start date", type: "date" },
    { key: "pm", label: "Project manager" },
    { key: "jobsite", label: "Jobsite" },
    { key: "scope", label: "Scope of work", type: "textarea" },
    { key: "cuts", label: "Cuts / notes", type: "textarea" },
  ];
  function projectEditor(p: Project, create = false) {
    const statusChoices = projectStatuses.filter((entry) => !entry.parent_id && (entry.enabled || (!create && entry.id === p.status)));
    const substatusChoices = Object.fromEntries(statusChoices.map((parent) => [
      parent.id,
      projectStatuses.filter((entry) => entry.parent_id === parent.id &&
        ((entry.enabled && parent.enabled) || (!create && entry.id === p.substatus_id)))
        .map((entry) => ({ value: entry.id, label: entry.name + (entry.enabled && parent.enabled ? "" : " (disabled)") })),
    ]));
    const fields = [
      ...projectFields.map((field) => (
        create && ["contractor_id", "pm"].includes(field.key) ? { ...field, required: true } : field
      )),
      { key: "fulfillmentMode", label: "Fulfillment", required: create,
        choices: fulfillmentModes.map((mode) => ({ value: mode, label: mode })) },
      { key: "status", label: "Status", required: true,
        choices: statusChoices.map((entry) => ({ value: entry.id, label: entry.name + (entry.enabled ? "" : " (disabled)") })) },
      { key: "substatus_id", label: "Substatus", dependsOn: { key: "status", choices: substatusChoices } },
    ];

    setEdit({
      title: create ? "Create project" : "Project details",
      singleColumn: true,
      fields: create
        ? [
            ...fields,
            {
              key: "template",
              label: "Copy schedules from (optional)",
              options: projects.map((p) => p.name),
            },
          ]
        : fields,
      initial: {
        ...p,
        contractor_id:
          contractors.find((c) => c.id === p.contractor_id)?.name || "",
        status: create ? defaultStatus : p.status,
        fulfillmentMode: projectFulfillment(p.data) || "",
        id: p.id,
      } as unknown as Row,
      save: async (r) => {
        if (operation.current) return;
        const contractor = contractors.find((c) => c.name === r.contractor_id);
        if ((create || r.contractor_id) && !contractor) {
          setError("Choose a contractor from the directory.");
          return;
        }
        if (!str(r.name).trim() || (create && !str(r.pm).trim())) {
          setError("Enter a project name and project manager.");
          return;
        }
        if (create && !isFulfillmentMode(r.fulfillmentMode)) {
          setError("Choose Deliver, Install or Will Call.");
          return;
        }
        const status = str(r.status);
        const substatus = str(r.substatus_id) || null;
        if (!statusChoices.some((entry) => entry.id === status) ||
            (substatus && !substatusChoices[status]?.some((entry) => entry.value === substatus))) {
          setError("Choose an available status and substatus.");
          return;
        }
        const { template, fulfillmentMode, ...record } = r;
        const next = {
          ...p,
          ...record,
          name: str(r.name).trim(),
          pm: str(r.pm).trim(),
          status,
          substatus_id: substatus,
          contractor_id: contractor?.id || null,
          start_date: r.start_date || null,
          data: {
            ...p.data,
            ...(isFulfillmentMode(fulfillmentMode)
              ? fulfillmentFields({ ...p.data, fulfillmentMode })
              : {}),
          },
        } as unknown as Project;
        if (create && template) {
          const source = projects.find((x) => x.name === template);
          if (!source) {
            setError("Choose an existing project template.");
            return;
          }
          const templateData = structuredClone(activePhase(source.data).data);
          const fresh = newProject().data;
          next.data = {
            ...templateData,
            ...fulfillmentFields(next.data),
            openings: [],
            milestones: {},
            takeoffSelection: {},
            links: [],
            references: templateData.references.map((r) => ({
              ...r,
              page: "",
              selection: "",
            })),
            phases: fresh.phases,
            activePhaseId: fresh.activePhaseId,
            phaseHistory: [],
          };
          next.data = persistActivePhase(next.data);
        }
        if (!create) {
          update(next);
          setEdit(null);
          return;
        }
        operation.current = true;
        setBusy(true);
        try {
          if (!demo) {
            const result = await supabase
              .from("projects")
              .insert(next)
              .select()
              .single();
            if (result.error) throw result.error;
            Object.assign(next, result.data);
          }
          setProjects((ps) => [next, ...ps]);
          setEdit(null);
          open(next);
          setNotice("Project created.");
        } catch (e) {
          setError(message(e));
        } finally {
          setBusy(false);
          operation.current = false;
        }
      },
    });
  }
  function rowEditor(kind: Kind, row?: Row, doorView = false) {
    if (!active) return;
    const defaultVendor = kind === "hardware" ? vendors.find((vendor) => vendor.name.toLowerCase() === "iml") : undefined;
    const initial = row || {
      id: crypto.randomUUID(),
      ...(kind === "hardware" ? { qty: 1, supplier: defaultVendor?.name || "" } : {}),
    };
    setEdit({
      title: row
        ? "Edit " + (str(row.name) || str(row.component))
        : "Add " +
          {
            walls: "wall type",
            doorTypes: "door type",
            hardware: "hardware item",
            openings: "opening",
          }[kind],
      fields: fields(kind, active.data, catalogs, vendors).filter((field) => !doorView ||
        ["doorType", "group", "fire", "doorMaterial", "doorFinish", "doorThickness", "pr", "notes"].includes(field.key))
        .map((field) => {
          if (kind === "openings" && field.key === "group") return { ...field, groupScopes };
          if (kind !== "doorTypes" || field.key !== "material") return field;
          const brands = ["", ...catalogs.filter((entry) => entry.category === "Door brands").map((entry) => entry.value)];
          const choices = Object.fromEntries(brands.map((brand) => {
            const materials = doorMaterialsForBrand(catalogs, brand);
            const current = brand === str(row?.brand) ? str(row?.material) : "";
            if (current && !materials.includes(current)) materials.push(current);
            return [brand, materials.map((value) => ({ value, label: value }))];
          }));
          return { ...field, dependsOn: { key: "brand", choices } };
        }),
      initial: kind === "hardware" ? { ...initial, group: hardwareGroupLabel(initial.group, groupScopes) } : initial,
      save: (r) => {
        if (kind === "hardware") {
          try {
            r = { ...r, group: resolveHardwareGroupId(str(r.group), knownHardwareGroups, groupScopes, str(row?.group)) };
          } catch (error) {
            setError(message(error));
            return;
          }
        }
        if (!r.supplier && kind === "hardware") r.supplier = defaultVendor?.name || "";
        if (kind === "openings") {
          const frameVendor = supplierFor("openings", r, active.data, vendors);
          if (!r.frameSupplier) r.frameSupplier = frameVendor?.name || "";
          if (!r.brand) r.brand = frameVendor?.name || "";
        }
        const opts = fields(kind, active.data, catalogs, vendors);
        for (const f of opts) {
          if (
            (f.options?.length || f.catalogOnly) &&
            r[f.key] &&
            r[f.key] !== row?.[f.key] &&
            !f.options?.includes(str(r[f.key]))
          ) {
            setError(
              `Choose an existing ${f.label.toLowerCase()}, or add it in Settings first.`,
            );
            return;
          }
        }
        if (
          kind !== "hardware" &&
          active.data[kind].some(
            (x) =>
              x.id !== r.id &&
              str(x.name).toLowerCase() === str(r.name).toLowerCase(),
          )
        ) {
          setError("That name is already used in this project.");
          return;
        }
        updateData(row
          ? replacePhaseRow(active.data, kind, row, r)
          : { ...active.data, [kind]: [...active.data[kind], r] });
        setError("");
        setEdit(null);
      },
    });
  }
  function removeRow(kind: Kind, row: Row) {
    if (!active) return;
    if (kind === "openings") {
      updateData({
        ...active.data,
        openings: active.data.openings.map((r) =>
          r.id === row.id ? { ...r, deleted: !r.deleted } : r,
        ),
      });
      return;
    }
    if (
      (kind === "walls" || kind === "doorTypes") &&
      active.data.openings.some(
        (o) => same(o[kind === "walls" ? "wall" : "doorType"], row.name),
      )
    ) {
      setError(
        "This item is used by an opening. Reassign those openings before removing it.",
      );
      return;
    }
    if (!confirm("Remove this item from the project?")) return;
    updateData({
      ...active.data,
      [kind]: active.data[kind].filter((r) => r.id !== row.id),
    });
  }
  function beginDeletion(phase?: ProjectPhase) {
    if (!active || role !== "global_admin" || busy || demo) return;
    if (dirty) { setError("Save your changes before deleting a project or phase."); return; }
    setDeleteError("");
    setDeleteTarget({ project: structuredClone(active), phase });
  }
  async function deleteWorkspaceTarget(confirmation: string) {
    if (!deleteTarget || operation.current || role !== "global_admin" || demo) return;
    operation.current = true;
    setBusy(true);
    setDeleteError("");
    try {
      const { project, phase } = deleteTarget;
      const { data, error: deletionError } = await supabase.rpc("delete_workspace_target", {
        p_project_id: project.id, p_phase_id: phase?.id || null,
        p_expected_version: project.version, p_confirmation: confirmation,
      });
      if (deletionError) throw deletionError;
      const saved = data.project as Project | null;
      setProjects((current) => saved ? current.map((item) => item.id === saved.id ? saved : item) : current.filter((item) => item.id !== project.id));
      setActive(saved);
      setDirty(false);
      setPhaseDetail(false);
      setDeleteTarget(null);
      setView("Projects");
      setError("");
      router.push(saved ? `/projects/${saved.id}` : "/projects");
      setNotice("Records deleted. Removing attached files…");
      try {
        const jobs = await pendingDeletionFiles();
        await cleanupDeletedFiles(jobs.filter((job) => job.id === data.job_id));
        setNotice(`${phase ? "Phase" : "Project"} and its exclusive files permanently deleted.`);
      } catch {
        setNotice("Records deleted. Some attached files may still need cleanup. Use Retry file cleanup to finish.");
      }
      setDeletionRevision((value) => value + 1);
    } catch (e) {
      setDeleteError(message(e));
    } finally {
      setBusy(false);
      operation.current = false;
    }
  }
  async function saveScheduleEvent(projectId: string, phaseId: string, event: PhaseScheduleEvent, remove = false) {
    if (!(demo || role === "global_admin" || role === "manager")) throw new Error("You cannot edit this schedule.");
    if (remove ? !event.id : !validScheduleEvent(event)) throw new Error("This schedule entry is invalid.");
    const current = activeRef.current?.id === projectId ? activeRef.current : projects.find((project) => project.id === projectId);
    if (!current) throw new Error("The project no longer exists.");
    const data = persistActivePhase(current.data);
    const phase = data.phases?.find((item) => item.id === phaseId);
    if (!phase) throw new Error("The phase no longer exists.");
    const scheduledWork = (phase.data.scheduledWork || []).filter((item) => item.id !== event.id);
    if (!remove) scheduledWork.push(event);
    const next = { ...current, data: { ...data, ...(phaseId === data.activePhaseId ? { scheduledWork } : {}),
      phases: data.phases?.map((item) => item.id === phaseId ? { ...item, data: { ...item.data, scheduledWork } } : item) } };
    if (operation.current) throw new Error("Wait for the current save to finish.");
    if (!await saveProject(next, current)) throw new Error("Resolve the save error and try again.");
  }
  async function duplicate() {
    if (!active || operation.current) return;
    const source = structuredClone({
      ...active,
      data: persistActivePhase(active.data),
    });
    if (!defaultStatus) { setError("Enable a project status before duplicating projects."); return; }
    const { project: copy, phaseIds } = duplicateProject(source);
    copy.status = defaultStatus;
    const copiedPaths: string[] = [];
    let projectCreated = false;
    operation.current = true;
    setBusy(true);
    setError("");
    setNotice("Duplicating project and files…");
    try {
      if (!demo) {
        const { data: inserted, error: projectError } = await supabase
          .from("projects")
          .insert({
            id: copy.id,
            name: copy.name,
            building: copy.building,
            contractor_id: copy.contractor_id,
            start_date: copy.start_date,
            pm: copy.pm,
            jobsite: copy.jobsite,
            scope: copy.scope,
            cuts: copy.cuts,
            status: copy.status,
            source_id: copy.source_id,
            data: copy.data,
            version: copy.version,
            updated_at: copy.updated_at,
          })
          .select()
          .single();
        if (projectError) throw projectError;
        projectCreated = true;
        Object.assign(copy, inserted);

        const { data: documents, error: documentError } = await supabase
          .from("project_documents")
          .select("*")
          .eq("project_id", source.id).is("archived_at", null);
        if (documentError) throw documentError;

        for (const document of documents || []) {
          const id = crypto.randomUUID();
          const phaseId = document.phase_id
            ? phaseIds.get(document.phase_id)
            : null;
          if (document.phase_id && !phaseId) {
            throw new Error(`Could not match the phase for ${document.file_name}.`);
          }
          const safeName = document.file_name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const path = `${copy.id}/${phaseId || "project"}/${id}/${safeName}`;
          const { data: file, error: downloadError } = await supabase.storage
            .from("project-documents")
            .download(document.storage_path);
          if (downloadError || !file) {
            throw new Error(downloadError?.message || `Could not read ${document.file_name}.`);
          }
          const { error: uploadError } = await supabase.storage
            .from("project-documents")
            .upload(path, file, {
              contentType: file.type || "application/pdf",
              upsert: false,
            });
          if (uploadError) throw uploadError;
          copiedPaths.push(path);

          const { error: copyError } = await supabase.from("project_documents").insert({
            id,
            project_id: copy.id,
            phase_id: phaseId,
            file_name: document.file_name,
            storage_path: path,
            document_type: document.document_type,
            revision_label: document.revision_label,
            folder: document.folder ?? null,
            description: document.description || "",
            page_count: document.page_count,
            status: document.status,
            analysis: document.analysis,
          });
          if (copyError) throw copyError;
        }
      }
      setProjects((current) => [copy, ...current]);
      open(copy);
      setNotice("Project duplicated with all phases and attached documents. Production milestones were reset.");
    } catch (e) {
      if (copiedPaths.length) {
        await supabase.storage.from("project-documents").remove(copiedPaths);
      }
      if (projectCreated) {
        await supabase.from("project_documents").delete().eq("project_id", copy.id);
        await supabase.from("projects").delete().eq("id", copy.id);
      }
      setNotice("");
      setError(`Could not duplicate project: ${message(e)}`);
    } finally {
      setBusy(false);
      operation.current = false;
    }
  }
  async function buildCloseoutPacket(files: ProjectDocument[], includeLetter: boolean) {
    if (!active || operation.current || busy) throw new Error("Wait for the current action to finish.");
    const project = active;
    setBusy(true);
    try {
      const [{ assembleCloseoutPacket }, { makeDocument, documentDownloadFilename }] = await Promise.all([
        import("@/lib/closeout-packet"), import("@/lib/documents"),
      ]);
      const attachments = [];
      if (includeLetter) attachments.push({ name: "Warranty and O&M letter", bytes: await makeDocument(project, "Warranty and O&M letter", {
        contractor: contractors.find((item) => item.id === project.contractor_id)?.name,
      }) });
      for (const file of files) {
        const result = await supabase.storage.from("project-documents").download(file.storage_path);
        if (result.error) throw new Error(`Could not read ${file.file_name}. ${result.error.message}`);
        attachments.push({ name: file.file_name, bytes: new Uint8Array(await result.data.arrayBuffer()) });
      }
      const type = "Operations and maintenance manual";
      const bytes = await assembleCloseoutPacket(project.name, attachments);
      const file = new File([new Uint8Array(bytes)], documentDownloadFilename(project.name, type), { type: "application/pdf" });
      if (!demo) {
        const { saveGeneratedProjectFile } = await import("@/lib/generated-project-file");
        await saveGeneratedProjectFile(project, type, file);
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url; link.download = file.name; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally { setBusy(false); }
  }
  async function exportOregonWorkbook() {
    if (!active || busy) return;
    const project = active;
    setBusy(true); setError("");
    try {
      const { createOregonOrderFile } = await import("@/lib/oregon-door-workbook");
      const file = await createOregonOrderFile(project, profileName);
      if (!demo) {
        const { saveGeneratedProjectFile } = await import("@/lib/generated-project-file");
        await saveGeneratedProjectFile(project, "Oregon Door order form", file);
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url; link.download = file.name; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Oregon Door order form downloaded for review.");
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  async function saveInstallerShortcut(phaseId: string, page: InstallerPlanPage) {
    const current = activeRef.current;
    if (!current || operation.current) throw new Error("Wait for the current save before adding a shortcut.");
    const data = persistActivePhase(current.data);
    const phase = data.phases?.find((entry) => entry.id === phaseId);
    if (!phase) throw new Error("The selected phase no longer exists.");
    const pages = (phase.data.installerPlanPages || []).filter((item) => item.documentId !== page.documentId || item.page !== page.page);
    const installerPlanPages = [...pages, page];
    const next = { ...current, data: {
      ...data, ...(data.activePhaseId === phaseId ? { installerPlanPages } : {}),
      phases: data.phases?.map((item) => item.id === phaseId ? { ...item, data: { ...item.data, installerPlanPages } } : item),
    } };
    activeRef.current = next;
    update(next);
    if (!await saveProject(next)) throw new Error("Resolve the project save error and try again.");
  }
  async function exportPDF(type: string, selectedTakeoffOnly = false) {
    if (!active) return;
    setBusy(true);
    setError("");
    try {
      const { downloadDocument } = await import("@/lib/documents");
      let documentCatalogs = catalogs;
      if (type === "Submittal" && !demo) {
        const result = await readAll("catalogs", "id");
        if (result.error) throw new Error(`Could not load hardware documents. ${result.error.message}`);
        documentCatalogs = result.data as Catalog[];
      }
      await downloadDocument(active, type, {
        catalogs: documentCatalogs,
        loadHardwareDocument: async (path) => {
          const result = await supabase.storage.from(HARDWARE_DOCUMENT_BUCKET).download(path);
          if (result.error) throw result.error;
          return new Uint8Array(await result.data.arrayBuffer());
        },
        labelKind,
        statusLabel: statusLabel(active),
        selectedTakeoffOnly,
        selected: labelMode === "selected" ? selected : undefined,
        contractor: contractors.find((c) => c.id === active.contractor_id)
          ?.name,
      }, demo ? undefined : (file) => saveGeneratedProjectFile(active, type, file));
      setNotice(demo ? type + " PDF downloaded." : "PDF saved to Project Compliance and downloaded.");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function backup() {
    if (!active) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(active, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = active.name.replace(/[^a-z0-9]/gi, "_") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function saveCatalogField(id: string, field: CatalogField, draft: string) {
    let value = catalogFieldValue(field, draft);
    if (!demo) {
      const result = await supabase
        .from("catalogs")
        .update({ [field]: value })
        .eq("id", id)
        .select("value, description, accessory, type, prep")
        .single();
      if (result.error) throw new Error(result.error.message);
      value = result.data[field] ?? "";
    }
    setCatalogs((rows) => applyCatalogField(rows, id, field, value));
    return value;
  }
  async function saveStandardAnchor(id: string, enabled: boolean) {
    setStandardSaving(true);
    setError("");
    try {
      if (!demo) {
        const result = await supabase.rpc("set_standard_anchor", { anchor_id: id, enabled });
        if (result.error) throw result.error;
        const refreshed = await supabase.from("catalogs").select("*").eq("category", "Anchors");
        if (refreshed.error) throw refreshed.error;
        setCatalogs(rows => [...rows.filter(row => row.category !== "Anchors"), ...refreshed.data as Catalog[]]);
      } else {
        setCatalogs(rows => rows.map(row => row.category !== "Anchors" ? row
          : { ...row, is_standard: row.id === id ? enabled : !enabled && row.is_standard }));
      }
    } catch (error) {
      setError(message(error));
    } finally {
      setStandardSaving(false);
    }
  }
  function settingsEditor(
    type: "contractors" | "catalogs",
    row?: Contractor | Catalog,
  ) {
    const categoryOnly = type === "catalogs" && groupCategorySettings;
    const fs: Field[] =
      type === "contractors"
        ? [
            { key: "name", label: "Contractor name", required: true },
            { key: "contact", label: "Contact name" },
            { key: "email", label: "Email" },
            { key: "phone", label: "Phone" },
          ]
        : categoryOnly ? [{ key: "value", label: "Name", required: true }]
        : [
            {
              key: "category",
              label: "Category",
              options: settingsCategories.filter((category) =>
                !["AI Prompts", "Project statuses", "Hardware Groups", "Standard Hardware Groups", standardHardwareGroupCategories].includes(category)),
              required: true,
            },
            { key: "value", label: "Value", required: true },
            { key: "description", label: "Description", type: "textarea" },
            ...hardwareComponentFields.map(([key, label]) => ({ key, label, visibleWhen: { key: "category", value: "Hardware components" } })),
            ...[...documentCategories, "Door materials"].filter((category) => catalogBrandCategory(category)).map((category) => ({ key: "brand", label: "Brand", options: catalogs.filter((brand) => brand.category === catalogBrandCategory(category)).map((brand) => brand.value), required: category !== "Door materials", visibleWhen: { key: "category", value: category } })),
            ...["Door cutsheets", "Frame cutsheets"].map((category) => ({ key: "match_value", label: category === "Door cutsheets" ? "Auto-match door material (optional)" : "Auto-match frame type (optional)", options: catalogs.filter((option) => option.category === cutsheetMatchCategory(category)).map((option) => option.value), visibleWhen: { key: "category", value: category } })),
          ];
    setEdit({
      title: categoryOnly ? row ? "Edit category" : "Add category" : row
        ? "Edit record"
        : type === "contractors"
          ? "Add contractor"
          : "Add setting",
      fields: fs,
      initial: (row ? { ...row, brand: catalogs.find((brand) => brand.id === (row as Catalog).brand_id)?.value || "" } : {
        id: crypto.randomUUID(),
        category: cat,
      }) as unknown as Row,
      save: async (r) => {
        if (operation.current) return;
        operation.current = true;
        setBusy(true);
        try {
          const payload: Record<string, unknown> = Object.fromEntries(
            ["id", ...fs.filter((f) => f.key !== "brand").map((f) => f.key)].map((k) => [k, r[k] || ""]),
          );
          if (type === "catalogs") {
            if (categoryOnly) {
              payload.category = standardHardwareGroupCategories;
              payload.description = "";
            }
            for (const [key] of hardwareComponentFields) {
              if (r.category === "Hardware components") payload[key] = catalogFieldValue(key, String(r[key] ?? ""));
              else delete payload[key];
            }
            payload.value = catalogFieldValue("value", String(payload.value));
            payload.brand_id = catalogBrandCategory(String(r.category)) && (r.category !== "Door materials" || r.brand)
              ? catalogBrandId(catalogs, String(r.category), String(r.brand || "")) : null;
            payload.match_value = cutsheetMatchCategory(String(r.category)) ? r.match_value || null : null;
            if ((row as Catalog | undefined)?.document_path && r.category !== (row as Catalog).category) throw new Error("Keep this record in its current category while it has an attached document.");
          }
          if (!demo) {
            const result = await supabase
              .from(type)
              .upsert(payload)
              .select()
              .single();
            if (result.error) throw result.error;
            Object.assign(payload, result.data);
          } else if (type === "catalogs" && !row) {
            payload.created_at = new Date().toISOString();
          }
          if (type === "contractors")
            setContractors((a) => [
              ...a.filter((x) => x.id !== r.id),
              payload as Contractor,
            ]);
          else
            setCatalogs((rows) => rows.some((existing) => existing.id === r.id)
              ? rows.map((existing) => existing.id === r.id ? { ...existing, ...payload } as Catalog : existing)
              : [...rows, payload as Catalog]);
          setEdit(null);
          setNotice("Setting saved.");
        } catch (e) {
          setError(message(e));
        } finally {
          setBusy(false);
          operation.current = false;
        }
      },
    });
  }
  async function deleteSetting(
    type: "contractors" | "catalogs",
    row: Contractor | Catalog,
  ) {
    if (
      !confirm(
        (row as Catalog).category === standardHardwareGroupCategories ? "Delete this category?" : "Delete this setting? Existing project values will remain unchanged.",
      )
    )
      return;
    try {
      if (
        type === "contractors" &&
        projects.some((p) => p.contractor_id === row.id)
      )
        throw new Error(
          "This contractor is used by a project. Reassign the projects first.",
        );
      if (type === "catalogs" && catalogs.some((component) => component.brand_id === row.id)) throw new Error("This brand is used by components or cutsheets. Reassign their brands first.");
      if (!demo) {
        const r = await supabase.from(type).delete().eq("id", row.id);
        if (r.error?.code === "23503" && (row as Catalog).category === standardHardwareGroupCategories)
          throw new Error("This category is used by a standard hardware group. Change the group's category first.");
        if (r.error?.code === "23503" && (row as Catalog).category === "Hardware components")
          throw new Error("This component is in a standard hardware group. Remove it from the group first.");
        if (r.error) throw r.error;
        const path = (row as Catalog).document_path;
        if (type === "catalogs" && path) await supabase.storage.from("hardware-component-documents").remove([path]);
      }
      if (type === "contractors")
        setContractors((x) => x.filter((v) => v.id !== row.id));
      else setCatalogs((x) => x.filter((v) => v.id !== row.id));
    } catch (e) {
      setError(message(e));
    }
  }
  function bulk(kind: Kind) {
    if (!active) return;
    const fs = fields(kind, active.data, catalogs, vendors);
    const groupScope: Field = { key: "groupScope", label: "Hardware group scope" };
    const importFields = kind === "openings" || kind === "hardware" ? [...fs, groupScope] : fs;
    setError("");
    setEdit({
      title: "Paste " + kind + " rows",
      fields: [
        {
          key: "text",
          label:
            "Paste CSV or tab-separated rows. Header row: " +
            fs.map((f) => f.key).join(", "),
          type: "textarea",
          required: true,
        },
      ],
      initial: { id: "bulk" },
      save: (r) => {
        try {
          const parsed = parseTable(str(r.text));
          if (parsed.length < 2)
            throw new Error("Include a header row and at least one data row.");
          const heads = parsed[0].map((h) => {
            const f = importFields.find(
              (f) =>
                f.key.toLowerCase() === h.trim().toLowerCase() ||
                f.label.toLowerCase() === h.trim().toLowerCase(),
            );
            if (!f) throw new Error("Unknown column: " + h);
            return f;
          });
          if (new Set(heads.map((f) => f.key)).size !== heads.length)
            throw new Error("Each column must appear only once.");
          const added = parsed.slice(1).map((values, i) => {
            if (values.length !== heads.length)
              throw new Error(
                `Row ${i + 2}: column count differs from headers.`,
              );
            const row: Row = { id: crypto.randomUUID() };
            heads.forEach((f, j) => {
              const value = values[j].trim();
              row[f.key] =
                f.type === "checkbox"
                  ? ["true", "yes", "1"].includes(value.toLowerCase())
                  : f.type === "number"
                    ? value === ""
                      ? ""
                      : Number(value)
                    : value;
              if (
                f.type === "number" &&
                value !== "" &&
                (!Number.isFinite(row[f.key]) || Number(row[f.key]) < 0)
              )
                throw new Error(
                  `Row ${i + 2}: ${f.label} must be a non-negative number.`,
                );
              if (f.key !== "group" && (f.options?.length || f.catalogOnly) && value && !f.options?.includes(value))
                throw new Error(`Row ${i + 2}: unknown ${f.label}: ${value}`);
            });
            if (row.group) {
              const scope = str(row.groupScope);
              const group = str(row.group);
              row.group = row.groupScope === undefined
                ? resolveHardwareGroupId(group, knownHardwareGroups, groupScopes)
                : scopedHardwareGroup(group, scope);
              if (scope) row.hardwareGroupScope = scope;
              const options = fs.find(field => field.key === "group")?.options;
              if (options?.length && !options.includes(str(row.group)))
                throw new Error(`Row ${i + 2}: unknown hardware group: ${hardwareGroupLabel(row.group, groupScopes)}`);
            }
            delete row.groupScope;
            for (const f of fs)
              if (f.required && (row[f.key] === undefined || row[f.key] === ""))
                throw new Error(`Row ${i + 2}: ${f.label} is required.`);
            if (row.veSelected && (!row.veBrand || !row.veComponent))
              throw new Error(
                `Row ${i + 2}: alternate hardware needs both brand and component.`,
              );
            return row;
          });
          if (kind !== "hardware") {
            const names = new Set(
              active.data[kind].map((r) => str(r.name).toLowerCase()),
            );
            for (const row of added) {
              const name = str(row.name).toLowerCase();
              if (names.has(name))
                throw new Error("Duplicate name: " + row.name);
              names.add(name);
            }
          }
          updateData({
            ...active.data,
            [kind]: [...active.data[kind], ...added],
          });
          setEdit(null);
          setNotice(
            `${added.length} rows added. Saving automatically.`,
          );
        } catch (e) {
          setError(message(e));
        }
      },
    });
  }
  function exportRows(kind: Kind) {
    if (!active) return;
    const fs = fields(kind, active.data, catalogs, vendors);
    const hasGroupScope = fs.some(f => f.key === "group") &&
      active.data[kind].some(row => splitHardwareGroup(row.group, groupScopes).scope);
    const content = [
      [...fs.map(f => csvCell(f.key)), ...(hasGroupScope ? ["groupScope"] : [])].join(","),
      ...active.data[kind].map(row => {
        const { id, scope } = splitHardwareGroup(row.group, groupScopes);
        const values = fs.map(f => csvCell(f.key === "group" ? id : row[f.key]));
        if (hasGroupScope) values.push(csvCell(scope));
        return values.join(",");
      }),
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob([content], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = kind + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function table(
    rows: Row[],
    columns: ScheduleColumn[],
    kind?: Kind,
  ) {
    const framesGrid = kind === "openings" && section === "Frames";
    const doorsGrid = section === "Doors";
    const wideGrid = framesGrid || doorsGrid || kind === "hardware";
    const sourceRows = (kind === "openings" || doorsGrid) && active ? new Map(active.data.openings.map((row) => [row.id, row])) : null;
    const draftKey = kind && active ? `${active.id}:${active.data.activePhaseId || "default"}:${kind}` : "";
    const draft = kind && draftKey ? (inlineDrafts[draftKey] || { id: "" }) : null;
    const draftFields = kind && active ? fields(kind, active.data, catalogs, vendors) : [];
    const optionsForCell = (row: Row, field: Field) =>
      kind === "doorTypes" && field.key === "material"
        ? doorMaterialsForBrand(catalogs, str(row.brand))
        : field.options;
    const draftHasValue = draftFields.some((field) => {
      const value = draft?.[field.key];
      return typeof value === "boolean" ? value : String(value ?? "").trim() !== "";
    });
    const updateDraft = (key: string, value: string | number | boolean) => {
      if (!draftKey || !draft) return;
      setInlineDrafts((current) => ({ ...current, [draftKey]: { ...draft, [key]: value } }));
    };
    const saveDraft = () => {
      if (!kind || !active || !draft || !draftKey) return false;
      const candidate: Row = { ...draft, id: crypto.randomUUID() };
      for (const field of draftFields) {
        const choices = optionsForCell(candidate, field);
        if ((choices?.length || field.catalogOnly) && candidate[field.key] && !choices?.includes(str(candidate[field.key]))) {
          setError(`Choose an existing ${field.label.toLowerCase()}, or add it in Settings first.`);
          return false;
        }
      }
      if (kind !== "hardware" && str(candidate.name).trim() && active.data[kind].some((row) => str(row.name).toLowerCase() === str(candidate.name).toLowerCase())) {
        setError("That name is already used in this project.");
        return false;
      }
      if (kind === "hardware" && !candidate.supplier) {
        candidate.supplier = vendors.find((vendor) => vendor.name.toLowerCase() === "iml")?.name || "";
      }
      if (kind === "openings") {
        const vendor = supplierFor("openings", candidate, active.data, vendors);
        if (!candidate.frameSupplier) candidate.frameSupplier = vendor?.name || "";
        if (!candidate.brand) candidate.brand = vendor?.name || "";
      }
      updateData({ ...active.data, [kind]: [...active.data[kind], candidate] });
      setInlineDrafts((current) => ({ ...current, [draftKey]: { id: "" } }));
      setError("");
      return true;
    };
    const filtered = rows.filter((r) =>
      (!(framesGrid || doorsGrid) || !r.deleted || (framesGrid && showDeletedFrames)) && Object.values(r)
        .join(" ")
        .toLowerCase()
        .includes(tableQuery.toLowerCase()),
    );
    const sorted: { row: Row; groupKey?: string; band?: number; startsGroup: boolean }[] = kind === "hardware"
      ? groupHardwareRows(filtered.filter(row => [row.group, row.brand, row.component, row.qty, row.frameMod, row.doorMod, row.doorPrep, row.veBrand, row.veComponent].some(value => str(value).trim())), hardwareSort, groupScopes)
      : filtered.map(row => ({ row, band: undefined, startsGroup: false }));
    const groupView = hardwareGroupViews[draftKey];
    const isGroupCollapsed = (groupKey?: string) => groupKey !== undefined &&
      Boolean(groupView?.collapsedByDefault) !== Boolean(groupView?.exceptions.has(groupKey));
    const displayRows = kind === "hardware"
      ? sorted.filter(({ groupKey, startsGroup }) => startsGroup || !isGroupCollapsed(groupKey))
      : sorted;
    const setAllGroupsCollapsed = (collapsedByDefault: boolean) =>
      setHardwareGroupViews(current => ({ ...current, [draftKey]: { collapsedByDefault, exceptions: new Set() } }));
    const toggleHardwareGroup = (groupKey: string) => setHardwareGroupViews(current => {
      const view = current[draftKey];
      const exceptions = new Set(view?.exceptions);
      if (exceptions.has(groupKey)) exceptions.delete(groupKey);
      else exceptions.add(groupKey);
      return { ...current, [draftKey]: { collapsedByDefault: view?.collapsedByDefault ?? false, exceptions } };
    });
    const renderCell = (row: Row, { key, label, calculated }: ScheduleColumn) => {
      const value = row[key];
      const fieldKey = kind === "hardware" && key === "selectedComponent" ? "componentSelection" : key;
      const field = kind && !calculated ? draftFields.find((candidate) => candidate.key === fieldKey) : undefined;
      const displayValue = key === "group" ? hardwareGroupLabel(value, groupScopes) : str(value);
      if (!kind || !field) {
        const text = typeof value === "boolean" ? (value ? "Yes" : "No") : displayValue;
        return text ? <span className="phase-cell-value" title={text}>{text}</span> : <span className="faint">—</span>;
      }
      const choices = optionsForCell(row, field);
      if ((framesGrid || fieldKey === "componentSelection") && field.catalogOnly && choices) {
        const saved = str(framesGrid ? sourceRows?.get(row.id)?.[key] : row[fieldKey]).trim();
        const isAnchor = key === "anchor";
        const automatic = displayValue && !saved ? `${displayValue} (auto)` : "Auto";
        const title = isAnchor && /^std$/i.test(displayValue) && row.depth
          ? `${displayValue} · Jamb depth ${row.depth}` : displayValue;
        return <select aria-label={`Edit ${label}`} title={title || undefined} value={saved} disabled={busy}
          onChange={event => void saveGridCell(kind, row, fieldKey, event.target.value)}>
          <option value="">{isAnchor || fieldKey === "componentSelection" ? automatic : "—"}</option>
          {saved && !choices.includes(saved) && <option value={saved}>{saved}</option>}
          {choices.map(option => <option key={option} value={option}>{option}</option>)}
        </select>;
      }
      if (field.type === "checkbox") return <input type="checkbox" aria-label={`Edit ${label}`} checked={!!value} disabled={busy} onChange={(event) => void saveGridCell(kind, row, key, event.target.checked)} />;
      const editorProps = {
        "aria-label": `Edit ${label}`,
        title: displayValue || undefined,
        disabled: busy,
        defaultValue: String(value ?? ""),
        onBlur: (event: FocusEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
          const next = event.currentTarget.value;
          if (framesGrid && key === "anchorQty" && !next && !str(sourceRows?.get(row.id)?.anchorQty).trim()) {
            event.currentTarget.value = str(value);
            return;
          }
          if (next !== String(value ?? "")) void saveGridCell(kind, row, key, next);
        },
      };
      if (key === "group") {
        if (choices) return <select key={`${row.id}:${key}:${str(value)}`} {...editorProps}>
          <option value="">—</option>
          <HardwareGroupOptions values={choices} scopes={groupScopes} current={str(value)} />
        </select>;
        return <input key={`${row.id}:${key}:${str(value)}`} {...editorProps} defaultValue={displayValue}
          onBlur={event => {
            if (event.currentTarget.value !== displayValue) void saveGridCell(kind, row, key, event.currentTarget.value);
          }} />;
      }
      if (field.type === "textarea") return <textarea key={`${row.id}:${key}:${String(value ?? "")}`} {...editorProps} rows={1} />;
      if (choices) return <select key={`${row.id}:${key}:${String(value ?? "")}`} {...editorProps}><option value="">—</option>{!choices.includes(String(value)) && value ? <option value={String(value)}>{String(value)}</option> : null}{choices.map((option) => <option key={option} value={option}>{option}</option>)}</select>;
      return <input key={`${row.id}:${key}:${String(value ?? "")}`} {...editorProps} type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"} min={field.type === "number" ? 0 : undefined} step={field.type === "number" ? "any" : undefined} />;
    };
    const searchRows = (
      <div className="search">
        <Search size={16} aria-hidden="true" />
        <input
          aria-label="Search rows"
          placeholder="Find an opening, component, or detail…"
          value={tableQuery}
          onChange={(event) => setTableQuery(event.target.value)}
        />
      </div>
    );
    return (
      <>
        {framesGrid ? (
          <div className="table-toolbar frame-schedule-toolbar">
            <div className="frame-schedule-heading">
              <h2>Frame schedule</h2>
              <span className="muted">{sorted.length} records</span>
            </div>
            <div className="frame-schedule-actions">
              {searchRows}
              <button className="button" onClick={() => rowEditor("openings")}><Plus size={16} /> Add opening</button>
              <OverflowActionsMenu label="Frame schedule actions" alignBelow actions={[
                { name: showDeletedFrames ? "Hide deleted" : "Show deleted", icon: <Trash2 size={16} aria-hidden="true" />, onClick: () => setShowDeletedFrames(value => !value) },
                { name: "CSV", icon: <Download size={16} aria-hidden="true" />, onClick: () => exportRows("openings") },
                { name: "Paste rows", icon: <ClipboardPaste size={16} aria-hidden="true" />, onClick: () => bulk("openings") },
              ]} />
            </div>
          </div>
        ) : (
          <div className={kind === "hardware" ? "table-toolbar phase-hardware-toolbar" : "table-toolbar"}>
            {searchRows}
            <span className="muted">{sorted.length} records</span>
            {kind === "hardware" && sorted.length > 0 && (
              <div className="hardware-group-actions" role="group" aria-label="Hardware group visibility">
                <button type="button" className="button secondary" onClick={() => setAllGroupsCollapsed(false)}>Expand all</button>
                <button type="button" className="button secondary" onClick={() => setAllGroupsCollapsed(true)}>Collapse all</button>
              </div>
            )}
            {kind && (
              <>
                {kind === "hardware" && <button className="button" onClick={() => rowEditor("hardware")}><Plus size={16} /> Add hardware item</button>}
                <button className="button secondary" onClick={() => exportRows(kind)}>CSV</button>
                <button className="button secondary" onClick={() => bulk(kind)}>Paste rows</button>
              </>
            )}
          </div>
        )}
        {kind === "hardware" && (
          <div className="phase-hardware-sort-controls">
            <label>Sort by
              <select aria-label="Sort hardware rows by" value={hardwareSort.key} onChange={(event) => setHardwareSort({ key: event.target.value, direction: "asc" })}>
                {columns.map(column => <option key={column.key} value={column.key}>{column.label}</option>)}
              </select>
            </label>
            <button type="button" className="button secondary"
              onClick={() => setHardwareSort(current => ({ ...current, direction: current.direction === "asc" ? "desc" : "asc" }))}>
              {hardwareSort.direction === "asc" ? "Ascending" : "Descending"}
            </button>
            <HardwareVeHelp />
          </div>
        )}
        <InfiniteRecordTable
          key={JSON.stringify([active?.id, active?.data.activePhaseId, section, tableQuery, kind === "hardware" ? hardwareSort : null])}
          rows={displayRows}
          formatStatus={kind === "hardware" && sorted.some(({ groupKey }) => isGroupCollapsed(groupKey))
            ? visible => `Showing ${visible.filter(({ startsGroup }) => startsGroup).length} of ${sorted.filter(({ startsGroup }) => startsGroup).length} groups · ${visible.filter(({ groupKey }) => !isGroupCollapsed(groupKey)).length} of ${sorted.length} items visible`
            : undefined}
          className="table-scroll phase-schedule-scroll"
          label={framesGrid ? "Frame schedule" : `${section} schedule`}
        >
          {(visibleRows) => <>
          <table className={`record-entry-table compact-record-table phase-schedule-table${wideGrid ? " phase-stacked-table" : ""}${kind === "hardware" ? " phase-hardware-table" : ""}`}>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} data-column={c.key} aria-sort={kind === "hardware" && hardwareSort.key === c.key ? hardwareSort.direction === "asc" ? "ascending" : "descending" : undefined}>
                    {kind === "hardware" ? (
                      <div className="hardware-column-heading">
                        <button type="button" className="hardware-sort" aria-label={`Sort by ${c.label}`}
                          onClick={() => setHardwareSort((current) => ({ key: c.key, direction: current.key === c.key && current.direction === "asc" ? "desc" : "asc" }))}>
                          {c.label}<span aria-hidden="true">{hardwareSort.key === c.key ? hardwareSort.direction === "asc" ? "↑" : "↓" : "↕"}</span>
                        </button>
                        {c.key === "veSelected" && <HardwareVeHelp />}
                      </div>
                    ) : c.label}
                  </th>
                ))}
                {(kind || doorsGrid) && <th className="schedule-row-actions"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map(({ row: r, band, groupKey, startsGroup }) => {
                const draftLabel = r.sourcePage ? `AI draft, PDF page ${r.sourcePage}` : "AI draft";
                const collapsed = isGroupCollapsed(groupKey);
                return (
                  <Fragment key={r.id}>
                    {startsGroup && groupKey !== undefined && (
                      <tr className="phase-hardware-group-heading" data-hardware-band={band}>
                        <td colSpan={columns.length + 1}>
                          <button type="button" className="hardware-group-toggle" aria-expanded={!collapsed} onClick={() => toggleHardwareGroup(groupKey)}>
                            <ChevronRight size={14} aria-hidden="true" />
                            {hardwareGroupLabel(r.group, groupScopes) || "Ungrouped hardware"}
                          </button>
                        </td>
                      </tr>
                    )}
                    {!collapsed && <tr className={r.deleted ? "excluded" : ""} data-hardware-band={band}>
                      {columns.map((c, i) => (
                        <td key={c.key} data-column={c.key} className={i === 0 ? "strong" : ""}>
                          {wideGrid && <span className="phase-cell-label">{c.label}</span>}
                          <div className={kind === "hardware" && i === 0 ? "phase-cell-content hardware-brand-content" : "phase-cell-content"}>
                            {renderCell(r, c)}
                            {i === 0 && r.reviewState === "ai-draft" && (kind === "hardware"
                              ? <span className="hardware-draft-icon" role="img" aria-label={draftLabel} title={draftLabel}>
                                  <Sparkles size={12} aria-hidden="true" />
                                </span>
                              : <small className="row-source-badge">AI draft · p. {str(r.sourcePage) || "?"}</small>)}
                          </div>
                        </td>
                      ))}
                      {doorsGrid && <td className="phase-row-actions"><button className="icon-button" aria-label={`Edit door ${r.name}`}
                        onClick={() => rowEditor("openings", sourceRows?.get(r.id), true)}><Pencil size={15} /></button></td>}
                      {kind && (
                        <td className="phase-row-actions">
                          <div className="row-actions">
                            {r.reviewState === "ai-draft" && <button type="button" className="icon-button phase-review-action" aria-label="Mark reviewed" title="Mark reviewed" disabled={busy} onClick={() => void markCandidateReviewed(kind, r)}><Check size={14} /></button>}
                            <button
                              className="icon-button"
                              aria-label={
                                "Edit " + (r.name || r.component || "row")
                              }
                              onClick={() => rowEditor(kind, sourceRows?.get(r.id) || r)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              className="icon-button"
                              aria-label={
                                kind === "openings"
                                  ? r.deleted
                                    ? "Restore opening"
                                    : "Exclude opening"
                                  : "Remove row"
                              }
                              onClick={() => removeRow(kind, r)}
                            >
                              {r.deleted ? (
                                <Plus size={15} />
                              ) : (
                                <Trash2 size={15} />
                              )}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>}
                  </Fragment>
                );
              })}
              {kind && kind !== "hardware" && draft && (
                <tr className="inline-add-row" aria-label="New row">
                  {columns.map((column, index) => {
                    const fieldKey = column.key;
                    const field = column.calculated ? undefined : draftFields.find((item) => item.key === fieldKey);
                    if (!field) return <td key={column.key} className="phase-draft-calculated">{index === 0 ? null : <span className="faint">—</span>}</td>;
                    const value = draft[fieldKey];
                    const choices = optionsForCell(draft, field);
                    const listId = `inline-${kind}-${fieldKey}`;
                    return <td key={column.key} className={`inline-draft-cell${index === 0 ? " strong" : ""}`}>
                      {wideGrid && <span className="phase-cell-label">{column.label}</span>}
                      <div className="phase-cell-content">
                      {field.catalogOnly && choices ? <select aria-label={field.label} value={str(value)} disabled={busy}
                        onChange={event => updateDraft(fieldKey, event.target.value)} onBlur={() => { if (draftHasValue) saveDraft(); }}>
                        <option value="">{fieldKey === "anchor" ? "Auto" : "—"}</option>
                        {choices.map(option => <option key={option} value={option}>{option}</option>)}
                      </select> : fieldKey === "group" && choices?.length ? <select aria-label={field.label} value={str(value)} disabled={busy}
                        onChange={event => updateDraft(fieldKey, event.target.value)} onBlur={() => { if (draftHasValue) saveDraft(); }}>
                        <option value="">—</option><HardwareGroupOptions values={choices} scopes={groupScopes} current={str(value)} />
                      </select> : field.type === "checkbox" ? <input aria-label={field.label} type="checkbox" checked={!!value} disabled={busy} onChange={(event) => updateDraft(fieldKey, event.target.checked)} onBlur={() => { if (draftHasValue) saveDraft(); }} /> : <>
                        <input aria-label={field.label} type={field.type === "number" ? "number" : "text"} min={field.type === "number" ? 0 : undefined} step="any" list={choices ? listId : undefined} value={String(value ?? "")} disabled={busy} onChange={(event) => updateDraft(fieldKey, field.type === "number" && event.target.value !== "" ? Number(event.target.value) : event.target.value)} onBlur={() => { if (draftHasValue) saveDraft(); }} />
                        {choices && <datalist id={listId}>{choices.map((option) => <option key={option} value={option} />)}</datalist>}
                      </>}
                      </div>
                    </td>;
                  })}
                  <td className="inline-draft-actions" />
                </tr>
              )}
            </tbody>
          </table>
          {!sorted.length && (
            <div className="empty">
              <Layers />
              <h3>No matching records</h3>
              <p>
                {kind === "hardware" ? "Add a hardware item or choose a library group."
                  : kind ? "Use the blank row to add a record." : "Try a different search."}
              </p>
            </div>
          )}
          </>}
        </InfiniteRecordTable>
      </>
    );
  }
  if (loading)
    return null;
  if (!ready)
    return (
      <>
        <Login onReady={load} />
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
      </>
    );
  if (!accessApproved) return <main className="login"><section><h1>Workspace access required</h1><p>{error || "Your access has been revoked or has not been approved."}</p><button className="button" onClick={async () => { await supabase.auth.signOut(); setReady(false); }}>Sign out</button></section></main>;
  return (
    <div className="app">
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <Brand />
        <div className="workspace-tag">
          <span className="avatar">FD</span>
          <div>
            Fortified Doorworks<small>Manufacturing workspace</small>
          </div>
        </div>
        <span className="nav-label">WORKSPACE</span>
        <button
          className={"nav " + (view === "Dashboard" ? "selected" : "")}
          onClick={() => navigate("Dashboard")}
        >
          <LayoutDashboard size={19} /> Dashboard
        </button>
        <button className={"nav " + (view === "Calendar" ? "selected" : "")} onClick={() => navigate("Calendar")}>
          <Clock3 size={19} /> Calendar
        </button>
        <button
          className={"nav " + (view === "Projects" ? "selected" : "")}
          onClick={() => navigate("Projects")}
        >
          <LayoutGrid size={19} /> Projects{" "}
          <span>{projects.filter((p) => p.status !== "Archived").length}</span>
        </button>
        <button
          className={"nav " + (view === "Contractors" ? "selected" : "")}
          onClick={() => navigate("Contractors")}
        >
          <Building2 size={19} /> Contractors
        </button>
        <button
          className={"nav " + (view === "Vendors" ? "selected" : "")}
          onClick={() => navigate("Vendors")}
        >
          <Truck size={19} /> Vendors
        </button>
        <button
          className={"nav " + (view === "Settings" ? "selected" : "")}
          onClick={() => navigate("Settings")}
        >
          <Settings size={19} /> Settings
        </button>
        {role === "global_admin" && <button className={"nav " + (view === "Access" ? "selected" : "")} onClick={() => navigate("Access")}><UsersRound size={19} /> Users &amp; access</button>}
      </aside>
      <div className="main">
        <header className="topbar">
          <button
            className="icon-button mobile-toggle"
            aria-label="Open navigation"
            onClick={() => setMobile(!mobile)}
          >
            <Menu />
          </button>
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} />
            <button
              onClick={() =>
                view === "Profile" ? closeProfile() : navigate("Projects")
              }
            >
              {view}
            </button>
            {active && (
              <>
                <ChevronRight size={14} />
                <span>{active.name}</span>
              </>
            )}
          </div>
          <div className="topbar-user">
            <button
              type="button"
              className="profile-trigger"
              aria-label={`Open profile for ${accountName || email}`}
              onClick={openProfile}
            >
              <span className="profile-trigger-name">
                {accountName || getProfileDisplayName(null, null, email)}
              </span>
              <span className="avatar profile-trigger-avatar" aria-hidden="true">
                {profileAvatar ? (
                  <img src={profileAvatar} alt="" />
                ) : (
                  initials(accountName || email)
                )}
              </span>
            </button>
          </div>
        </header>
        <main className={active && phaseDetail ? "content phase-workspace-content" : "content"} inert={busy || profileSaving || avatarBusy}>
          {view === "Profile" ? (
            <section className="profile-page" aria-busy={profileSaving || avatarBusy}>
              <button type="button" className="back-link" onClick={closeProfile}>
                <ArrowLeft size={16} /> Back to workspace
              </button>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">YOUR ACCOUNT</span>
                  <h1>Profile</h1>
                  <p>Manage the name, photo, and email shown for your account.</p>
                </div>
              </div>
              <div className="profile-layout">
                <section className="panel profile-panel">
                  <div className="profile-photo-row">
                    <span className="avatar profile-photo" aria-hidden="true">
                      {profileAvatar ? (
                        <img src={profileAvatar} alt="" />
                      ) : (
                        initials(profileName || email)
                      )}
                    </span>
                    <div className="profile-photo-actions">
                      <strong>Profile picture</strong>
                      <small>JPEG, PNG, or WebP up to 2 MB.</small>
                      <div className="profile-photo-buttons">
                        <label
                          className={
                            "button secondary" +
                            (avatarBusy || demo ? " disabled" : "")
                          }
                          htmlFor="profile-avatar-upload"
                        >
                          <Camera size={16} />
                          {avatarBusy ? "Uploading…" : "Change picture"}
                        </label>
                        {profileAvatar && (
                          <button
                            type="button"
                            className="text-button"
                            disabled={avatarBusy || demo}
                            onClick={removeProfileAvatar}
                          >
                            Remove picture
                          </button>
                        )}
                      </div>
                      <input
                        id="profile-avatar-upload"
                        className="sr-only"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={avatarBusy || demo}
                        onChange={(event) => {
                          void uploadProfileAvatar(event.currentTarget.files?.[0]);
                          event.currentTarget.value = "";
                        }}
                      />
                    </div>
                  </div>
                  <p className="profile-help">Workspace role: {roleLabels[role]}</p>
                  <form className="profile-form" onSubmit={saveProfile}>
                    <label>
                      Name
                      <input
                        autoComplete="name"
                        maxLength={80}
                        required
                        value={profileName}
                        disabled={demo || profileSaving}
                        onChange={(event) => setProfileName(event.target.value)}
                      />
                    </label>
                    <label>
                      Email
                      <input
                        autoComplete="email"
                        type="email"
                        maxLength={254}
                        required
                        value={profileEmail}
                        disabled={demo || profileSaving}
                        onChange={(event) => setProfileEmail(event.target.value)}
                      />
                    </label>
                    <p className="profile-help">
                      We’ll send a confirmation link before an email change takes effect.
                    </p>
                    {profileError && (
                      <p className="error" role="alert">{profileError}</p>
                    )}
                    {profileMessage && (
                      <p className="success-note" role="status">{profileMessage}</p>
                    )}
                    {demo && (
                      <p className="profile-help">Profile editing is unavailable in local preview.</p>
                    )}
                    <button
                      className="button"
                      disabled={demo || profileSaving || avatarBusy}
                    >
                      {profileSaving ? "Saving…" : "Save profile"}
                    </button>
                  </form>
                </section>
                <section className="panel profile-signout">
                  <div>
                    <h2>Sign out</h2>
                    <p>Sign out of Fortified Doorworks on this device.</p>
                  </div>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={demo || profileSaving || avatarBusy}
                    onClick={() => void signOut()}
                  >
                    <LogOut size={16} /> Sign out
                  </button>
                </section>
              </div>
            </section>
          ) : (
          <div className="workspace-content">
          {demo && (
            <div className="notice">
              Local preview — edits stay in this browser session.
            </div>
          )}
          {error && (
            <div className="error" role="alert">
              <AlertCircle size={18} />
              {error}
              <button aria-label="Dismiss error" onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {role === "global_admin" && !demo && <DeletionCleanup revision={deletionRevision} />}
          {notice && (
            <div className="notice" role="status">
              <Check size={16} />
              {notice}
            </div>
          )}
          {!active && view === "Dashboard" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">WORKSPACE AT A GLANCE</span>
                  <h1>Dashboard</h1>
                  <p>Key numbers from your project pipeline.</p>
                </div>
                <button
                  className="button"
                  onClick={() => projectEditor(newProject(), true)}
                >
                  <Plus size={18} /> New project
                </button>
              </div>
              <div className="metrics">
                <Metric
                  label="Active projects"
                  value={
                    summaries.filter(
                      (p) => !["Complete", "Archived"].includes(p.status),
                    ).length
                  }
                  icon={<Layers />}
                />
                <Metric
                  label="Openings tracked"
                  value={summaries.reduce(
                    (n, p) => n + p.computed.frames.length,
                    0,
                  )}
                  icon={<DoorOpen />}
                />
                <Metric
                  label="In production"
                  value={
                    summaries.filter((p) => p.status === "In production").length
                  }
                  icon={<Package />}
                />
                <Metric
                  label="Completed projects"
                  value={
                    summaries.filter((p) => p.status === "Complete").length
                  }
                  icon={<Check />}
                />
              </div>
              <DashboardActivity projects={projects} statuses={projectStatuses} />
              <section className="panel dashboard-detail-panel">
                <div className="panel-heading"><h2>Ready to invoice</h2></div>
                {billingReady.length ? <ul>{billingReady.map(({ project, phase }) => <li key={phase.id}>
                  <a href={`/projects/${project.id}/phases/${phase.id}`}>{project.name} · {phase.name}</a>
                </li>)}</ul> : <p>No phases are ready to invoice.</p>}
              </section>
            </>
          )}
          {!active && view === "Calendar" && <PhaseCalendar projects={projects} editable={demo || role === "manager" || role === "global_admin"} onChange={saveScheduleEvent} />}
          {!active && view === "Projects" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>
                    Projects<span className="count">{projects.length}</span>
                  </h1>
                </div>
                <button
                  className="button"
                  onClick={() => projectEditor(newProject(), true)}
                >
                  <Plus size={18} /> New project
                </button>
              </div>
              <section className="panel">
                <div className="filters project-filter-toolbar">
                  <div className="search">
                    <Search size={18} />
                    <input
                      aria-label="Search projects"
                      placeholder="Search projects, contractors, or jobsite…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className={`project-filter-toggle${projectFilterCount ? " is-active" : ""}`}
                    aria-expanded={projectFiltersOpen}
                    aria-controls="project-column-filters"
                    onClick={() => setProjectFiltersOpen((open) => !open)}
                  >
                    <ListFilter size={16} aria-hidden="true" />
                    Filters
                    {!!projectFilterCount && <span className="project-filter-count">{projectFilterCount}</span>}
                  </button>
                </div>
                <div id="project-column-filters" className="project-column-filters" hidden={!projectFiltersOpen}>
                  <div className="project-filter-fields">
                    {projectSortColumns.map(({ label, key }) => key === "status" ? (
                      <label key={key}>
                        {label}
                        <select value={filter} onChange={(event) => {
                          setFilter(event.target.value);
                          setSubstatusFilter("");
                        }}>
                          <option value="">All statuses</option>
                          {enabledStatuses.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                        </select>
                      </label>
                    ) : (
                      <label key={key}>
                        {label}
                        <select value={projectColumnFilters[key] ?? ""} onChange={(event) => {
                          const value = event.target.value;
                          setProjectColumnFilters((current) => ({ ...current, [key]: value }));
                        }}>
                          <option value="">Any</option>
                          {projectFilterOptions(summaries, key, contractorNames).map((option) => (
                            <option key={option} value={option}>{option}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                    {!!filter && projectStatuses.some((entry) => entry.enabled && entry.parent_id === filter) && (
                      <label>
                        Substatus
                        <select value={substatusFilter} onChange={(event) => setSubstatusFilter(event.target.value)}>
                          <option value="">All substatuses</option>
                          {projectStatuses.filter((entry) => entry.enabled && entry.parent_id === filter)
                            .map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                  <div className="project-filter-footer">
                    <span role="status">{visible.length} {visible.length === 1 ? "project" : "projects"} shown</span>
                    <button type="button" className="project-filter-clear" disabled={!projectFilterCount} onClick={() => {
                      setProjectColumnFilters({});
                      setFilter("");
                      setSubstatusFilter("");
                    }}>Clear filters</button>
                  </div>
                </div>
                <div className="project-table-head" aria-label="Project columns">
                  <span aria-hidden="true" />
                  {projectSortColumns.map(({ label, key }) => (
                    <span key={key}>{projectColumn(label, key)}</span>
                  ))}
                  <span aria-hidden="true" />
                </div>
                <div className="project-list">
                  {visible.map((p) => (
                    <button
                      className="project-row"
                      key={p.id}
                      onClick={() => open(p)}
                    >
                      <span className="project-icon">
                        <Building2 size={18} />
                      </span>
                      <div className="project-name">
                        <h3>{p.name}</h3>
                      </div>
                      <span className="project-meta-cell">{p.building || "Independent project"}</span>
                      <span className="project-meta-cell">{(p.contractor_id && contractorNames.get(p.contractor_id)) || "Not assigned"}</span>
                      <span className="project-meta-cell">{p.pm || "Not assigned"}</span>
                      <span
                        className={
                          "badge status-" +
                          p.status.toLowerCase().replaceAll(" ", "-")
                        }
                      >
                        {statusLabel(p)}
                      </span>
                      <div className="opening-count">
                        <strong>{p.computed.frames.length}</strong>
                        <small>{p.computed.phaseCount} phase{p.computed.phaseCount === 1 ? "" : "s"}</small>
                      </div>
                      <div className="progress-cell">
                        <div>
                          <span>Production</span>
                          <b>{p.computed.progress}%</b>
                        </div>
                        <progress value={p.computed.progress} max="100" />
                      </div>
                      <ArrowUpRight className="row-arrow" size={18} />
                    </button>
                  ))}
                  {!visible.length && (
                    <div className="empty">
                      <Layers />
                      <h3>No projects found</h3>
                      <p>Create your first project or adjust the filters.</p>
                    </div>
                  )}
                </div>
              </section>
              <div className="workspace-footer">
                <span>
                  <span className="orange-square" /> FORTIFIED DOORWORKS
                </span>
                <span>Designed around the way you build.</span>
              </div>
            </>
          )}
          {!active && view === "Contractors" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">WORKSPACE DIRECTORY</span>
                  <h1>Contractors</h1>
                  <p>Maintain the companies linked to your projects.</p>
                </div>
                <button
                  className="button"
                  onClick={() => settingsEditor("contractors")}
                >
                  <Plus size={18} /> Add contractor
                </button>
              </div>
              <div className="panel table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Contact</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contractors.map((c) => (
                      <tr key={c.id}>
                        <td className="strong">{c.name}</td>
                        <td>{c.contact || "—"}</td>
                        <td>{c.email || "—"}</td>
                        <td>{c.phone || "—"}</td>
                        <td>
                          <button
                            className="icon-button"
                            aria-label={"Edit " + c.name}
                            onClick={() => settingsEditor("contractors", c)}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={"Delete " + c.name}
                            onClick={() => deleteSetting("contractors", c)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {!active && view === "Access" && <AccessManagement email={email} role={role} demo={demo} />}
          {!active && view === "Vendors" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">MANAGE SUPPLIERS</span>
                  <h1>Vendors</h1>
                  <p>Supplier contacts and default lead times for project schedules.</p>
                </div>
              </div>
              <VendorDirectory
                vendors={vendors}
                setVendors={setVendors}
                manager={canManageProduction(role)}
                demo={demo}
              />
            </>
          )}
          {!active && view === "Settings" && (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow">MANAGE THE DETAILS</span>
                  <h1>Settings</h1>
                  {role === "global_admin" && <button className="button secondary" onClick={() => navigate("Access")}>Manage users &amp; access</button>}
                  <p>
                    Shared options for door schedules, frames, and hardware.
                  </p>
                </div>
                {cat !== "Project statuses" && cat !== "AI Prompts" && !groupSettings && !catalogAddLabel && <button
                  className="button"
                  onClick={() => settingsEditor("catalogs")}
                >
                  <Plus size={18} /> Add option
                </button>}
              </div>
              <div className="settings-layout">
                <nav className="settings-nav">
                  {settingsCategories.map((c) => (
                    <button
                      key={c}
                      className={c === cat ? "active" : ""}
                      onClick={() => {
                        setCat(c);
                        window.history.pushState(null, "", settingsSectionUrl(window.location.search, c));
                      }}
                    >
                      {c}
                      {c === "Hardware Groups" && !demo && !hardwareGroupLibrary.loading && !hardwareGroupLibrary.error && <span>{hardwareGroupLibrary.groups.length}</span>}
                      {c !== "Hardware Groups" && c !== "Standard Hardware Groups" && <span>
                        {c === "Project statuses" ? projectStatuses.length : c === "AI Prompts" ? 5 : catalogs.filter((x) => x.category === c).length}
                      </span>}
                    </button>
                  ))}
                </nav>
                {cat === "Hardware Groups" ? <HardwareGroupSettings library={hardwareGroupLibrary} catalogs={catalogs} demo={demo} writable={canManageProduction(role)} />
                  : cat === "Standard Hardware Groups" ? <StandardHardwareGroupSettings catalogs={catalogs} demo={demo}
                    writable={demo || canManageProduction(role)}
                    categories={sortCatalogs(catalogs.filter(row => row.category === standardHardwareGroupCategories), "value")} />
                  : cat === "AI Prompts" ? <ExtractionPromptSettings demo={demo} writable={demo || role === "manager" || role === "global_admin"} /> : cat === "Project statuses" ? <ProjectStatusSettings entries={projectStatuses} demo={demo}
                  writable={demo || role === "manager" || role === "global_admin"}
                  onChange={(entry) => {
                    setProjectStatuses((rows) => [...rows.filter((row) => row.id !== entry.id), entry]
                      .sort((a, b) => a.name.localeCompare(b.name)));
                    if (!entry.enabled && entry.id === filter) { setFilter(""); setSubstatusFilter(""); }
                    if (!entry.enabled && entry.id === substatusFilter) setSubstatusFilter("");
                  }} /> : <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>{cat}</h2>
                      <p>{groupCategorySettings ? "Manage the names shown in the standard hardware group dropdown." : "Changes to text fields save when you leave the field."}</p>
                      {hasCatalogDocuments(cat) && <p>Attach the reference PDF for this product. Door and frame cutsheets can match a brand and material/type automatically, or be chosen when editing the schedule.</p>}
                    </div>
                    {catalogAddLabel && <button type="button" className="button" onClick={() => settingsEditor("catalogs")}><Plus size={16} /> {catalogAddLabel}</button>}
                  </div>
                  <div className="hardware-settings-search">
                    {hasCatalogDocuments(cat) && <label className="search"><Search size={16} /><input type="search" aria-label={isHardwareSettings ? "Search hardware components by part number or description" : `Search ${cat.toLowerCase()} by value or description`} placeholder={isHardwareSettings ? "Search part number or description…" : "Search value or description…"} value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} /></label>}
                    {!isHardwareSettings && !groupCategorySettings && <label className="catalog-sort">Sort by
                      <select value={catalogSort} onChange={(event) => setCatalogSort(event.target.value as CatalogSort)}>
                        <option value="value">Value: A–Z</option>
                        <option value="newest">Created: newest first</option>
                        <option value="oldest">Created: oldest first</option>
                      </select>
                    </label>}
                    {isHardwareSettings && (hasHardwareFilters || catalogQuery.trim()) && <button type="button" className="text-button" onClick={() => {
                      setCatalogQuery("");
                      setHardwareFilters({});
                    }}>Clear filters</button>}
                    <span role="status">{visibleCatalogs.length} of {catalogs.filter((row) => row.category === cat).length} records</span>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          {settingsColumns.map((column) => {
                            if (!isHardwareSettings || column === "Actions" || column === "Automatic match" || column === "Standard") {
                              return <th scope="col" key={column}>{groupCategorySettings && column === "Value" ? "Name" : column}</th>;
                            }
                            const columnTitle = column === "Value" ? "Part Number" : column;
                            const direction = hardwareColumnSort.column === column ? hardwareColumnSort.direction : undefined;
                            const SortIcon = direction === "ascending" ? ArrowUp : direction === "descending" ? ArrowDown : ArrowUpDown;
                            return <th scope="col" key={column} aria-sort={direction} className="hardware-settings-column">
                              <button type="button" className="project-sort" aria-label={`Sort by ${columnTitle}`} onClick={() => {
                                setHardwareColumnSort((previous) => ({ column, direction: previous.column === column && previous.direction === "ascending" ? "descending" : "ascending" }));
                              }}>
                                {columnTitle}<SortIcon size={14} aria-hidden="true" />
                              </button>
                              <input type="search" aria-label={`Filter by ${columnTitle}`} placeholder={column === "Created" ? "Date or Unknown" : `Filter ${columnTitle.toLowerCase()}`} value={hardwareFilters[column] ?? ""} onChange={(event) => {
                                const value = event.target.value;
                                setHardwareFilters((previous) => ({ ...previous, [column]: value }));
                              }} />
                            </th>;
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {visibleCatalogs.map((c) => {
                          const componentCell = (key: (typeof hardwareComponentFields)[number][0], label: string) => <td key={key}>
                            <SettingCell value={c[key] || ""} label={label + " for " + c.value}
                              onSave={(value) => saveCatalogField(c.id, key, value)} />
                          </td>;
                          const cells = {
                            "Frame Ad": componentCell("accessory", "Frame Ad"),
                            "Door Type": componentCell("type", "Door Type"),
                            "Door Prep": componentCell("prep", "Door Prep"),
                            Standard: <td key="Standard"><input type="checkbox" aria-label={`Standard anchor: ${c.value}`}
                              checked={Boolean(c.is_standard)} disabled={standardSaving || c.is_standard}
                              onChange={event => void saveStandardAnchor(c.id, event.target.checked)} /></td>,
                            Value: <td key="Value" className="strong">
                                <SettingCell
                                  value={c.value}
                                  label={`${catalogValueLabel} ${c.value}`}
                                  required
                                  onSave={(value) => saveCatalogField(c.id, "value", value)}
                                />
                                {c.ai_generated && <small className="row-source-badge">AI generated</small>}
                            </td>,
                            Created: <td key="Created" className="catalog-created-date">
                                {catalogCreatedDate(c) === "Unknown"
                                  ? <span title="This record was created before creation dates were tracked.">Unknown</span>
                                  : <time dateTime={c.created_at!}>{catalogCreatedDate(c)}</time>}
                            </td>,
                            Brand: <td key="Brand"><HardwareComponentBrand component={c} brands={settingsBrands} demo={demo} onChange={updateCatalog} /></td>,
                            "Automatic match": <td key="Automatic match"><CutsheetMatch component={c} options={settingsMatchOptions} demo={demo} onChange={updateCatalog} /></td>,
                            Description: <td key="Description">
                                <SettingCell
                                  value={c.description || ""}
                                  label={cat + " description " + c.value}
                                  multiline
                                  onSave={(value) => saveCatalogField(c.id, "description", value)}
                                />
                            </td>,
                            Document: <td key="Document"><HardwareComponentDocument component={c} demo={demo} onChange={updateCatalog} /></td>,
                            Actions: <td key="Actions">
                                <button
                                  className="icon-button"
                                  aria-label={"Edit " + c.value}
                                  onClick={() => settingsEditor("catalogs", c)}
                                >
                                  <Pencil size={16} />
                                </button>
                                <button
                                  className="icon-button"
                                  aria-label={"Delete " + c.value}
                                  disabled={Boolean(c.is_standard)}
                                  onClick={() => deleteSetting("catalogs", c)}
                                >
                                  <Trash2 size={16} />
                                </button>
                            </td>,
                          };
                          return <tr key={c.id}>{settingsColumns.map((column) => cells[column])}</tr>;
                        })}
                        {!visibleCatalogs.length && <tr><td colSpan={settingsColumns.length}>{isHardwareSettings && hasHardwareFilters
                          ? "No records match your filters."
                          : catalogQuery && hasCatalogDocuments(cat) ? "No records match your search." : "No options yet."}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </section>}
              </div>
            </>
          )}
          {active && !phaseDetail && (
            <>
              <div className="page-heading detail-heading phase-list-heading">
                <div>
                  <div className="phase-title">
                    <h1>{active.name}</h1>
                    <span className="badge">{statusLabel(active)}</span>
                  </div>
                </div>
                <div className="actions">
                  {role === "global_admin" && !demo && <button className="button secondary" disabled={busy} onClick={() => beginDeletion()}><Trash2 size={16} /> Delete project</button>}
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => setDuplicateConfirmationOpen(true)}
                  >
                    <Copy size={16} /> Duplicate project
                  </button>
          <button className="button" disabled={!dirty || busy} onClick={() => { autosaveBlocked.current = null; void saveProject(); }}><Save size={16} />{busy ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>
                </div>
              </div>
              <div className="project-overview-grid">
                <section className="panel project-details-panel">
                  <div className="panel-heading">
                    <div><h2>Project details</h2><p>Key information for this job.</p></div>
                    <button className="button secondary" onClick={() => projectEditor(active)}><Pencil size={15} /> Edit details</button>
                  </div>
                  <div className="project-detail-grid">
                    <div><small>Building</small><strong>{active.building || "Not specified"}</strong></div>
                    <div><small>Contractor</small><strong>{contractors.find((item) => item.id === active.contractor_id)?.name || "Not assigned"}</strong></div>
                    <div><small>Project manager</small><strong>{active.pm || "Not assigned"}</strong></div>
                    <div><small>Start date</small><strong>{active.start_date || "Not scheduled"}</strong></div>
                    <div><small>Fulfillment</small><strong>{fulfillmentMode || "Needs selection"}</strong></div>
                    <div><small>Billing</small><strong>{(() => {
                      const phases = active.data.phases || [];
                      const states = phases.map((phase) => phaseInvoiceState(phase.data, fulfillmentMode));
                      if (!states.length || states.some((state) => state === "Pending fulfillment")) return "Pending fulfillment";
                      return states.every((state) => state === "Invoiced") ? "Invoiced" : "Ready to invoice";
                    })()}</strong></div>
                    <div className="project-detail-wide"><small>Jobsite</small><strong>{active.jobsite || "No jobsite entered"}</strong></div>
                    {active.scope && <div className="project-detail-wide"><small>Scope of work</small><strong className="project-scope-text">{active.scope}</strong></div>}
                  </div>
                </section>
                <section className="panel phase-list-panel">
                  <div className="panel-heading">
                    <div><h2>Phases</h2><p>Choose a work package to view openings, takeoff, and production.</p></div>
                    <button className="button" onClick={createPhase}><Plus size={17} /> New phase</button>
                  </div>
                  <div className="phase-list">
                    {(active.data.phases || []).map((phase, index) => (
                      <div className="phase-list-row" key={phase.id}>
                        <button className="phase-list-open" onClick={() => switchPhase(phase.id)}>
                          <span className="phase-list-number">{String(index + 1).padStart(2, "0")}</span>
                          <span className="phase-list-copy"><strong>{phase.name}</strong><small>{phase.data.openings.length} openings</small></span>
                        </button>
                        <PhaseActionsMenu
                          phaseName={phase.name}
                          onOpen={() => void switchPhase(phase.id)}
                          onRename={() => renamePhase(phase)}
                          onDelete={role === "global_admin" && !demo ? () => beginDeletion(phase) : undefined}
                          deleteDisabled={busy}
                        />
                      </div>
                    ))}
                    {!(active.data.phases || []).length && <div className="empty"><Layers /><h3>No phases yet</h3><p>Create a phase to organize this project’s work.</p></div>}
                  </div>
                </section>
                <ProjectFiles key={`${active.id}:${deletionRevision}`} projectId={active.id} demo={demo}
                  canRemove={role === "global_admin" && !demo} onPin={saveInstallerShortcut}
                  phases={active.data.phases || [activePhase(active.data)]}
                  activePhaseId={activePhase(active.data).id}
                  onAddHardwareGroup={addLibraryGroupToPhase}
                  onProgressSaved={() => refreshExtractedProject(active.id)}
                  onApply={async (phaseId, rows, onlyIfEmpty) => {
                    const data = persistActivePhase(active.data);
                    const targetPhase = (data.phases || []).find((phase) => phase.id === phaseId);
                    if (!targetPhase) throw new Error("The selected phase could not be found.");
                    if (onlyIfEmpty && phaseHasTakeoffData(targetPhase.data)) return false;
                    if (!demo && rows.hardware?.some(row => !row.componentSelection && !row.sourceRequirement)) {
                      const hardware = await resolveHardwareCatalog(supabase, rows.hardware.map(row => ({
                        ...row, component: str(row.component), brand: str(row.brand), name: str(row.component),
                        componentSelection: str(row.componentSelection),
                        sourceRequirement: row.sourceRequirement === true,
                      })), true);
                      const refreshed = await readAll("catalogs", "id");
                      if (!refreshed.error) setCatalogs(refreshed.data as Catalog[]);
                      if (activeRef.current !== active) throw new Error("The project changed while loading hardware options. Apply the results again.");
                      rows = { ...rows, hardware: hardware.map(({ catalogComponent, ...row }) => ({
                        ...row, componentSelection: row.componentSelection || catalogComponent,
                      })) };
                    }
                    const assigned = applyHardwareGroupAliases(targetPhase.data, rows);
                    const phases = (data.phases || []).map((phase) => phase.id === phaseId ? {
                      ...phase, data: { ...phase.data, ...Object.fromEntries(Object.entries(assigned).map(([kind, additions]) =>
                        [kind, mergePhaseCandidateRows(phase.data[kind as Kind] || [], additions || [])])) },
                    } : phase);
                    const current = phases.find((phase) => phase.id === data.activePhaseId);
                    const next = { ...active, data: withUniqueHardwareGroups({ ...data, ...(current?.data || {}), phases },
                      { projectName: active.name, projectBuilding: active.building, editedPhaseId: phaseId }) };
                    update(next);
                    if (!await saveProject(next)) throw new Error("Draft entries are in this page, but the project could not be saved. Resolve the save error before leaving.");
                    return true;
                  }} />
              </div>
              <ProductionSnapshot
                className="project-snapshot-panel"
                title="Project Snapshot"
                phases={active.data.phases || [activePhase(active.data)]}
                mode={fulfillmentMode}
                delivering={active.data.delivering === true}
                installing={active.data.installing === true}
              />
            </>
          )}
          {active && derived && phaseDetail && (
            <>
              <div className="phase-workspace-header">
                <div className="phase-workspace-title">
                  <h1 className="project-phase-title">
                    <span>{active.name}</span>
                    <span className="project-phase-separator" aria-hidden="true">
                      |
                    </span>
                    <select
                      className="project-phase-select"
                      aria-label="Select phase"
                      value={activePhase(active.data).id}
                      onChange={(event) => switchPhase(event.target.value)}
                    >
                      {(active.data.phases || [activePhase(active.data)]).map((phase) => (
                        <option key={phase.id} value={phase.id}>
                          {phase.name}
                        </option>
                      ))}
                    </select>
                  </h1>
                  <span className="badge">{statusLabel(active)}</span>
                </div>
                <div className="actions">
                  <button
                    className="back-link"
                    onClick={async () => {
                      if (dirty) {
                        if (busy) { setNotice("Saving is still in progress. Wait a moment, then return to phases."); return; }
                        if (!(await saveProject())) return;
                      }
                      setPhaseDetail(false); setNotice(""); setError(""); if (active) router.push(`/projects/${active.id}`);
                    }}
                  >
                    <ArrowLeft size={16} /> All phases
                  </button>
                  <button className="button secondary" onClick={beginPhaseSplit}>
                    <Layers size={16} /> Split phase
                  </button>
                  {role === "global_admin" && !demo && (
                    <button className="button secondary" disabled={busy} onClick={() => beginDeletion(activePhase(active.data))}>
                      <Trash2 size={16} /> Delete phase
                    </button>
                  )}
                  {dirty && <span className="label" role="status">
                    {busy ? "Saving…" : autosaveBlocked.current === active ? "Save failed" : "Saving automatically…"}
                  </span>}
                  {autosaveBlocked.current === active && !busy && (
                    <button className="button secondary" onClick={() => { autosaveBlocked.current = null; void saveProject(active); }}>Retry save</button>
                  )}
                </div>
              </div>
              <nav className="tabs phase-workspace-tabs">
                {sections.map((s) => (
                  <button
                    className={s === section ? "active" : ""}
                    key={s}
                    onClick={() => {
                      setSection(s);
                      setTableQuery("");
                    }}
                  >
                    {s}
                    {s === "Frames" && <span>{reviewCounts?.openings || 0}</span>}
                  </button>
                ))}
              </nav>
              {section === "Overview" && !!active.data.installerPlanPages?.length &&
                <InstallerPlanPages projectId={active.id} pages={active.data.installerPlanPages}
                  onRemove={role === "global_admin" || role === "manager" ? (page) => update({
                    ...active, data: { ...active.data, installerPlanPages: active.data.installerPlanPages?.filter((item) =>
                      item.documentId !== page.documentId || item.page !== page.page) },
                  }) : undefined} />}
              {section === "Schedule" && <PhaseCalendar projects={[active]} projectId={active.id} phaseId={activePhase(active.data).id}
                editable={demo || role === "manager" || role === "global_admin"} onChange={saveScheduleEvent} />}
              {section === "Overview" && (
                <>
                  <div className="overview-grid">
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>Job information</h2>
                        <button
                          className="text-button"
                          onClick={() => projectEditor(active)}
                        >
                          <Pencil size={15} /> Edit details
                        </button>
                      </div>
                      <dl className="details">
                        {[
                          [
                            "Contractor",
                            contractors.find(
                              (c) => c.id === active.contractor_id,
                            )?.name,
                          ],
                          ["Start date", active.start_date],
                          ["Project manager", active.pm],
                          ["Jobsite", active.jobsite],
                          ["Scope of work", active.scope],
                          ["Cuts / notes", active.cuts],
                        ].map(([k, v]) => (
                          <div key={k}>
                            <dt>{k}</dt>
                            <dd>{v || "Not entered"}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                    <ProductionSnapshot
                      title="Phase Snapshot"
                      phases={[activePhase(active.data)]}
                      mode={fulfillmentMode}
                delivering={active.data.delivering === true}
                      installing={active.data.installing === true}
                    />
                  </div>
                  {derived.warnings.length > 0 && (
                    <section className="panel review-panel">
                      <div className="panel-heading">
                        <h2>
                          <AlertCircle size={18} /> Review before release
                        </h2>
                        <span className="label">
                          {derived.warnings.length} items
                        </span>
                      </div>
                      <ul>
                        {derived.warnings.slice(0, 12).map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                      {derived.warnings.length > 12 && (
                        <p className="muted">
                          And {derived.warnings.length - 12} more. Review
                          opening details before manufacturing.
                        </p>
                      )}
                    </section>
                  )}
                </>
              )}
              {kindNames[section] && (
                <section className="panel">
                  {section === "Hardware" && !demo && (
                    <PhaseHardwareGroups key={`${active.id}:${activePhase(active.data).id}`}
                      projectId={active.id} phaseId={activePhase(active.data).id} openings={active.data.openings}
                      onAdd={(...args) => addLibraryGroupToPhase(activePhase(active.data).id, ...args)}
                      onExtractionComplete={() => refreshExtractedProject(active.id, activePhase(active.data).id)} />
                  )}
                  {table(
                    section === "Hardware"
                      ? hardwareReviewRows(active.data)
                      : active.data[kindNames[section]],
                    scheduleColumns[kindNames[section]],
                    kindNames[section],
                  )}
                </section>
              )}
              {section === "Frames" && scheduleRows && (
                <section className="panel frame-schedule-panel">
                  {table(scheduleRows.frames, scheduleColumns.openings, "openings")}
                </section>
              )}
              {section === "Doors" && scheduleRows && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Door schedule</h2>
                      <p>
                        Calculated from openings, door types, and hardware
                        groups.
                      </p>
                    </div>
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => exportPDF("Opening schedule")}
                    >
                      <Download size={16} /> Export PDF
                    </button>
                  </div>
                  {table(scheduleRows.doors, scheduleColumns.doors)}
                </section>
              )}
              {section === "Takeoff" && (
                <>
                  <div className="section-heading">
                    <div>
                      <h2>Project takeoff</h2>
                      <p>
                        Live totals from all active openings. Excluded openings
                        are not counted.
                      </p>
                    </div>
                    <div className="actions">
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={() => exportPDF("Takeoff", true)}
                      >
                        Selected PDF
                      </button>
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={() => exportPDF("Takeoff")}
                      >
                        <Download size={16} /> Download all
                      </button>
                    </div>
                  </div>
                  <div className="takeoff-grid">
                  {[
                    ["Hardware", derived.hardwareTakeoff],
                    ["Doors", derived.doorTakeoff],
                    ["Frames", derived.frameTakeoff],
                  ].map(([name, rs]) => (
                    <section className="panel takeoff-panel" key={str(name)}>
                      <div className="panel-heading">
                        <h2>{str(name)}</h2>
                        <span className="label">
                          {(rs as { count: number }[]).reduce(
                            (n, r) => n + r.count,
                            0,
                          )}{" "}
                          pieces
                        </span>
                      </div>
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>Selected</th>
                              <th>Part / component</th>
                              <th>Quantity</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(
                              rs as {
                                name: string;
                                count: number;
                                brand?: string;
                              }[]
                            ).map((r, i) => (
                              <tr key={i}>
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={
                                      "Select " + str(name) + " " + r.name
                                    }
                                    checked={
                                      !!active.data.takeoffSelection?.[
                                        JSON.stringify([
                                          name,
                                          r.brand || "",
                                          r.name,
                                        ])
                                      ]
                                    }
                                    onChange={(e) =>
                                      updateData({
                                        ...active.data,
                                        takeoffSelection: {
                                          ...active.data.takeoffSelection,
                                          [JSON.stringify([
                                            name,
                                            r.brand || "",
                                            r.name,
                                          ])]: e.target.checked,
                                        },
                                      })
                                    }
                                  />
                                </td>
                                <td>
                                  {r.brand && (
                                    <small className="cell-brand">
                                      {r.brand}
                                    </small>
                                  )}
                                  {r.name}
                                </td>
                                <td className="quantity">{r.count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  ))}
                  </div>
                </>
              )}
              {section === "Production" && (
                <>
                <ProductionTracker
                  key={`${active.id}:${activePhase(active.data).id}:${email}`}
                  projectId={active.id}
                  phaseId={activePhase(active.data).id}
                  openings={derived.frames}
                  projects={projects}
                  email={email}
                  employeeName={profileName || email}
                  manager={canManageProduction(role)}
                  demo={demo}
                  scannedOpeningId={scannedItem}
                  scannedKind={scannedKind}
                  onMilestone={recordWorkMilestone}
                />
                <AnchorPackage
                  data={activePhase(active.data).data}
                  catalogs={catalogs}
                  onChange={(phaseData) => updateData({ ...active.data, ...phaseData })}
                />
                <InstallationEstimator
                  data={activePhase(active.data).data}
                  onChange={(phaseData) => updateData({ ...active.data, ...phaseData })}
                />
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Production board</h2>
                      <p>
                        Check a milestone to record today’s date. Click its date
                        to correct it.
                      </p>
                    </div>
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => exportPDF("Build sheet")}
                    >
                      <Download size={16} /> Build sheet
                    </button>
                  </div>
                  {scannedItem && (
                    <div className="scan-action-card" role="status">
                      <div>
                        <strong>{scannedKind} label scanned</strong>
                        <p>
                          {derived.frames.find((row) => row.id === scannedItem)
                            ?.name || scannedItem} — verify this is the right item, then record its next stage.
                        </p>
                      </div>
                      <button className="button" onClick={completeScannedStep}>
                        Record next stage
                      </button>
                      <button
                        className="button secondary"
                        onClick={() => {
                          setScannedItem("");
                          setScannedKind("");
                        }}
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                  <div className="table-toolbar">
                    <div className="search">
                      <Search size={16} />
                      <input
                        aria-label="Search production openings"
                        placeholder="Search opening mark…"
                        value={tableQuery}
                        onChange={(e) => setTableQuery(e.target.value)}
                      />
                    </div>
                    <span className="label">{productionProgress}% complete</span>
                    {(demo || role === "global_admin" || role === "manager") && billing !== "Pending fulfillment" && (
                      <button type="button" className="button secondary" disabled={busy} onClick={() => updateData({
                        ...active.data, invoicedAt: billing === "Invoiced" ? undefined : new Date().toISOString(),
                      })}>
                        {billing === "Invoiced" ? "Reopen billing" : "Mark invoiced"}
                      </button>
                    )}
                  </div>
                  <div className="table-scroll production phase-schedule-scroll">
                    <table className="phase-schedule-table phase-stacked-table phase-milestone-table">
                      <thead>
                        <tr>
                          <th>Opening</th>
                          {productionStages.map((s) => (
                            <th key={s}>{s}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {derived.frames
                          .filter((o) =>
                            str(o.name)
                              .toLowerCase()
                              .includes(tableQuery.toLowerCase()),
                          )
                          .map((o) => (
                            <tr key={o.id}>
                              <td className="strong" data-column="name"><span className="phase-cell-label">Opening</span><span className="phase-cell-value">{o.name}</span></td>
                              {productionStages.map((s) => {
                                const label = <span className="phase-cell-label">{s}</span>;
                                if (fulfillmentMode && !fulfillmentApplies(o, fulfillmentItemForStage(s))) return <td key={s}>{label}<span className="faint">—</span></td>;
                                const date =
                                  active.data.milestones[o.id]?.[s] || "";
                                return (
                                  <td key={s}>
                                    {label}
                                    <div className="phase-cell-content">
                                    <input
                                      aria-label={`${o.name}: ${s}`}
                                      type="checkbox"
                                      checked={!!date}
                                      onChange={(e) =>
                                        updateData({
                                          ...active.data,
                                          milestones: {
                                            ...active.data.milestones,
                                            [o.id]: {
                                              ...active.data.milestones[o.id],
                                              [s]: e.target.checked
                                                ? new Date().toLocaleDateString(
                                                    "en-CA",
                                                  )
                                                : "",
                                            },
                                          },
                                        })
                                      }
                                    />
                                    {date && (
                                      <input
                                        aria-label={`${o.name}: ${s} date`}
                                        type="date"
                                        value={date === "Complete" ? "" : date}
                                        onChange={(e) =>
                                          updateData({
                                            ...active.data,
                                            milestones: {
                                              ...active.data.milestones,
                                              [o.id]: {
                                                ...active.data.milestones[o.id],
                                                [s]:
                                                  e.target.value || "Complete",
                                              },
                                            },
                                          })
                                        }
                                      />
                                    )}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </section>
                </>
              )}
              {section === "Documents" && (
                <>
                  <ElevationBuilder
                    openings={activePhase(active.data).data.openings}
                    drawings={activePhase(active.data).data.elevations || []}
                    onChange={(elevations) => updateData({ ...active.data, elevations })}
                  />
                  <DoorProductionForms
                    openings={activePhase(active.data).data.openings}
                    woodOrders={activePhase(active.data).data.woodDoorOrders || []}
                    machiningSpecs={activePhase(active.data).data.machiningSpecs || []}
                    onWoodOrders={(woodDoorOrders) => updateData({ ...active.data, woodDoorOrders })}
                    onMachiningSpecs={(machiningSpecs) => updateData({ ...active.data, machiningSpecs })}
                  />
                  <ContractorDocuments
                    project={active}
                    contractor={contractors.find((c) => c.id === active.contractor_id)?.name}
                    busy={busy}
                    onChange={updateData}
                    onDownload={exportPDF}
                  />
                  <CloseoutPacketBuilder key={active.id} projectId={active.id} demo={demo} busy={busy}
                    letterReady={canIssueCloseoutLetter({ ...emptyCloseoutLetter, ...active.data.closeoutLetter }, contractors.find((item) => item.id === active.contractor_id)?.name)}
                    onBuild={buildCloseoutPacket} />
                  <section className="panel dashboard-detail-panel">
                    <div className="panel-heading"><div><h2>Oregon Door order form</h2><p>Export the supplier workbook with the phase’s wood door orders for review.</p></div>
                      <button className="button" disabled={busy || !active.data.woodDoorOrders?.some((order) => /\boregon\b/i.test(order.manufacturer))}
                        onClick={() => void exportOregonWorkbook()}>Download order workbook</button>
                    </div>
                  </section>
                  <div className="document-grid">
                    {[
                      "Submittal",
                      "Door selection sheet",
                      "Takeoff",
                      "Opening schedule",
                      "Build sheet",
                      "Elevation drawings",
                      "Wood door order form",
                      "Door machining specifications",
                    ].map((t) => (
                      <button
                        className="document-card"
                        disabled={busy}
                        key={t}
                        onClick={() => exportPDF(t)}
                      >
                        <span className="document-icon">
                          <FileText />
                        </span>
                        <h3>{t}</h3>
                        <span>
                          Download PDF <ArrowUpRight size={16} />
                        </span>
                      </button>
                    ))}
                  </div>
                  <section className="panel reference-panel">
                    <div className="panel-heading">
                      <h2>Document references</h2>
                      <button
                        className="text-button"
                        onClick={() =>
                          setEdit({
                            title: "Add document reference",
                            fields: [
                              {
                                key: "name",
                                label: "Reference",
                                required: true,
                              },
                              { key: "page", label: "Document / page number" },
                              { key: "selection", label: "Selection" },
                            ],
                            initial: { id: crypto.randomUUID() },
                            save: (r) => {
                              updateData({
                                ...active.data,
                                references: [...active.data.references, r],
                              });
                              setEdit(null);
                            },
                          })
                        }
                      >
                        <Plus size={16} /> Add reference
                      </button>
                    </div>
                    <div className="reference-list">
                      {active.data.references.map((r) => (
                        <div key={r.id}>
                          <strong>{r.name}</strong>
                          <input
                            aria-label={r.name + " page"}
                            placeholder="Document / page"
                            value={str(r.page)}
                            onChange={(e) =>
                              updateData({
                                ...active.data,
                                references: active.data.references.map((x) =>
                                  x.id === r.id
                                    ? { ...x, page: e.target.value }
                                    : x,
                                ),
                              })
                            }
                          />
                          <input
                            aria-label={r.name + " selection"}
                            placeholder="Selection"
                            value={str(r.selection)}
                            onChange={(e) =>
                              updateData({
                                ...active.data,
                                references: active.data.references.map((x) =>
                                  x.id === r.id
                                    ? { ...x, selection: e.target.value }
                                    : x,
                                ),
                              })
                            }
                          />
                          <button
                            className="icon-button"
                            aria-label={"Remove " + r.name}
                            onClick={() =>
                              updateData({
                                ...active.data,
                                references: active.data.references.filter(
                                  (x) => x.id !== r.id,
                                ),
                              })
                            }
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="links">
                      <label>
                        Submittal links (one URL per line)
                        <textarea
                          value={active.data.links.join("\n")}
                          onChange={(e) =>
                            updateData({
                              ...active.data,
                              links: e.target.value.split("\n"),
                            })
                          }
                        />
                      </label>
                      {active.data.links
                        .filter((url) => /^https?:\/\//i.test(url))
                        .map((url, i) => (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            key={i}
                          >
                            Open linked document {i + 1}{" "}
                            <ArrowUpRight size={14} />
                          </a>
                        ))}
                    </div>
                  </section>
                  <div className="section-heading">
                    <p>
                      Download a complete project backup, including any unsaved
                      changes.
                    </p>
                    <button className="button secondary" onClick={backup}>
                      Export JSON backup
                    </button>
                  </div>
                </>
              )}
              {section === "Label printing" && (
                <>
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Print labels</h2>
                        <p>{labelKind === "Anchors"
                          ? "One consolidated anchor package label for this phase."
                          : "One label per opening. Long hardware lists continue onto additional labels."}</p>
                      </div>
                    </div>
                    <div className="label-controls">
                      <label>
                        Label contents
                        <select
                          value={labelKind}
                          onChange={(e) => setLabelKind(e.target.value)}
                        >
                          {["Doors", "Frames", "Hardware", "Anchors"].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Opening selection
                        <select
                          value={labelMode}
                          onChange={(e) => setLabelMode(e.target.value)}
                        >
                          <option value="all">All active openings</option>
                          <option value="selected">
                            Choose openings below
                          </option>
                        </select>
                      </label>
                    </div>
                    <div className="opening-chips">
                      {derived.frames.map((o) => (
                        <label
                          className={selected.includes(o.id) ? "chosen" : ""}
                          key={o.id}
                        >
                          <input
                            type="checkbox"
                            checked={selected.includes(o.id)}
                            onChange={(e) => {
                              setLabelMode("selected");
                              setSelected(
                                e.target.checked
                                  ? [...selected, o.id]
                                  : selected.filter((id) => id !== o.id),
                              );
                            }}
                          />
                          {o.name}
                        </label>
                      ))}
                    </div>
                    <div className="label-actions">
                      <button
                        className="button"
                        disabled={
                          busy ||
                          derived.frames.length === 0 ||
                          (labelKind !== "Anchors" && labelMode === "selected" && !selected.length)
                        }
                        onClick={() => exportPDF("labels")}
                      >
                        <Download size={16} /> Generate labels
                      </button>
                    </div>
                  </section>
                </>
              )}
            </>
          )}
          </div>
          )}
        </main>
      </div>
      <div className="save-toast-region" role="status" aria-atomic="true">
        {savedToast && <div className="save-toast"><Check size={16} aria-hidden="true" /> Saved</div>}
      </div>
      {edit && (
        <Editor
          key={edit.initial.id + edit.title}
          {...edit}
          onSave={edit.save}
          externalError={error}
          busy={busy}
          singleColumn={edit.singleColumn}
          onClose={() => setEdit(null)}
        />
      )}
      {splitOpen && active && (
        <PhaseSplitDialog
          phase={activePhase(active.data)}
          firstName={splitFirstName}
          secondName={splitSecondName}
          secondOpeningIds={splitSecondIds}
          error={error}
          onFirstName={setSplitFirstName}
          onSecondName={setSplitSecondName}
          onToggle={(id, checked) =>
            setSplitSecondIds((ids) =>
              checked ? [...ids, id] : ids.filter((value) => value !== id),
            )
          }
          onClose={() => setSplitOpen(false)}
          onConfirm={confirmPhaseSplit}
        />
      )}
      {deleteTarget && <DeleteTargetDialog name={deleteTarget.phase?.name || deleteTarget.project.name} phase={!!deleteTarget.phase} busy={busy} error={deleteError} onClose={() => setDeleteTarget(null)} onConfirm={(confirmation) => void deleteWorkspaceTarget(confirmation)} />}
      {duplicateConfirmationOpen && active && (
        <DuplicateProjectDialog
          projectName={active.name}
          busy={busy}
          onClose={() => setDuplicateConfirmationOpen(false)}
          onConfirm={() => {
            setDuplicateConfirmationOpen(false);
            void duplicate();
          }}
        />
      )}
    </div>
  );
}
function DuplicateProjectDialog({
  projectName,
  busy,
  onClose,
  onConfirm,
}: {
  projectName: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  return (
    <dialog ref={dialog} className="editor split-editor" onCancel={onClose}>
      <header>
        <div>
          <span className="eyebrow">DUPLICATE PROJECT</span>
          <h2>Make a copy of {projectName}?</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
          disabled={busy}
        >
          <X size={20} />
        </button>
      </header>
      <div className="duplicate-project-copy">
        <p>The copy will be a separate project and will include:</p>
        <ul>
          <li>
            Project details, every phase, and all opening and takeoff data.
          </li>
          <li>Attached project and phase documents.</li>
          <li>
            New project, phase, and opening IDs, so the copy is independent.
          </li>
        </ul>
        <p>
          Production milestones and takeoff selections will be cleared, and the
          copy will start in Planning. The original project will not change.
        </p>
      </div>
      <footer>
        <button
          type="button"
          className="button secondary"
          onClick={onClose}
          disabled={busy}
        >
          Cancel
        </button>
        <button
          type="button"
          className="button"
          onClick={onConfirm}
          disabled={busy}
        >
          <Copy size={16} /> Duplicate project
        </button>
      </footer>
    </dialog>
  );
}
function PhaseSplitDialog({
  phase,
  firstName,
  secondName,
  secondOpeningIds,
  error,
  onFirstName,
  onSecondName,
  onToggle,
  onClose,
  onConfirm,
}: {
  phase: ProjectPhase;
  firstName: string;
  secondName: string;
  secondOpeningIds: string[];
  error: string;
  onFirstName: (value: string) => void;
  onSecondName: (value: string) => void;
  onToggle: (id: string, checked: boolean) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  return (
    <dialog ref={dialog} className="editor split-editor" onCancel={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm();
        }}
      >
        <header>
          <div>
            <span className="eyebrow">SPLIT WORK PACKAGE</span>
            <h2>Split {phase.name}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <div className="form-grid split-name-fields">
          <label>
            First phase
            <input
              required
              value={firstName}
              onChange={(event) => onFirstName(event.target.value)}
            />
          </label>
          <label>
            Second phase
            <input
              required
              value={secondName}
              onChange={(event) => onSecondName(event.target.value)}
            />
          </label>
        </div>
        <section className="split-allocation">
          <div>
            <h3>Assign openings</h3>
            <p>Selected openings move to the second phase. The rest stay in the first.</p>
          </div>
          {phase.data.openings.length ? (
            <div className="split-opening-list">
              {phase.data.openings.map((opening) => (
                <label key={opening.id}>
                  <input
                    type="checkbox"
                    checked={secondOpeningIds.includes(opening.id)}
                    onChange={(event) => onToggle(opening.id, event.target.checked)}
                  />
                  <span>{str(opening.name) || "Unnamed opening"}</span>
                  <small>
                    {str(opening.room) || str(opening.doorType) || "Opening"}
                  </small>
                </label>
              ))}
            </div>
          ) : (
            <p className="empty-phase-note">This phase has no openings yet. Both new phases will start empty.</p>
          )}
        </section>
        {error && <p role="alert" className="error split-error">{error}</p>}
        <footer>
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button">Create phases</button>
        </footer>
      </form>
    </dialog>
  );
}
function Metric({
  label,
  value,
  icon,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
}) {
  return (
    <div className="metric">
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <span className="metric-icon">{icon}</span>
    </div>
  );
}
