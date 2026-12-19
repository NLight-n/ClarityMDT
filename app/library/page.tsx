"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  List,
  Loader2,
  Paperclip,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Video,
  ZoomIn,
  ZoomOut,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useAlertContext } from "@/contexts/AlertContext";
import { PdfCanvasViewer } from "@/app/cases/[id]/components/PdfCanvasViewer";
import {
  LIBRARY_ACCEPT_ATTR,
  LIBRARY_MAX_FILE_SIZE,
  canManageLibraryRole,
  formatLibraryFileSize,
  isLibraryFileAllowed,
  isVideoFile,
} from "@/lib/library/constants";
import { compressImageIfNeeded } from "@/lib/utils/compressImage";

interface LibrarySection {
  id: string;
  name: string;
  description: string | null;
  _count?: { items: number };
}

interface LibraryItem {
  id: string;
  sectionId: string;
  title: string;
  description?: string | null;
  fileName: string;
  fileType: string;
  fileSize: number;
  category: "ARTICLES" | "IMAGES" | "OTHERS";
  createdAt: string;
  section?: { id: string; name: string };
  uploadedBy?: { id: string; name: string };
  _count?: { caseLinks: number };
}

const COLLAPSED_WIDTH = 44;

export default function LibraryPage() {
  const { data: session } = useSession();
  const canManage = canManageLibraryRole(session?.user?.role);

  const { alert, confirm } = useAlertContext();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sections, setSections] = useState<LibrarySection[]>([]);
  const [loadingSections, setLoadingSections] = useState(true);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);

  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const [sectionSearch, setSectionSearch] = useState("");
  const [itemSearch, setItemSearch] = useState("");

  const [expandedGroups, setExpandedGroups] = useState({
    ARTICLES: true,
    IMAGES: true,
    OTHERS: true,
  });

  // Adjustable column widths (px) & collapse state
  const [sectionsWidth, setSectionsWidth] = useState(220);
  const [listWidth, setListWidth] = useState(260);
  const [columnsCollapsed, setColumnsCollapsed] = useState(false);
  const [hoveredCol, setHoveredCol] = useState<"sections" | "list" | null>(null);
  const [resizingCol, setResizingCol] = useState<"sections" | "list" | null>(null);

  const resizeStartRef = useRef<{
    col: "sections" | "list";
    startX: number;
    startWidth: number;
  } | null>(null);

  // Create section dialog
  const [createSectionOpen, setCreateSectionOpen] = useState(false);
  const [newSectionName, setNewSectionName] = useState("");
  const [newSectionDesc, setNewSectionDesc] = useState("");
  const [creatingSection, setCreatingSection] = useState(false);

  // Edit section dialog
  const [editingSection, setEditingSection] = useState<LibrarySection | null>(null);
  const [editSectionName, setEditSectionName] = useState("");
  const [editSectionDesc, setEditSectionDesc] = useState("");
  const [savingSection, setSavingSection] = useState(false);

  // Edit item dialog
  const [editingItem, setEditingItem] = useState<LibraryItem | null>(null);
  const [editItemTitle, setEditItemTitle] = useState("");
  const [editItemDesc, setEditItemDesc] = useState("");
  const [savingItem, setSavingItem] = useState(false);

  // Upload state
  const [uploading, setUploading] = useState(false);

  // Preview viewer state
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [pdfData, setPdfData] = useState<ArrayBuffer | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [zoom, setZoom] = useState(1);

  // Image pan state
  const [imgPan, setImgPan] = useState({ x: 0, y: 0 });
  const [isImgPanning, setIsImgPanning] = useState(false);
  const imgPanStartRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  const selectedSection = useMemo(
    () => sections.find((s) => s.id === selectedSectionId) || null,
    [sections, selectedSectionId]
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  const isOfficeFile = (item: LibraryItem | null) => {
    if (!item) return false;
    const lowerName = item.fileName.toLowerCase();
    return (
      item.fileType === "application/msword" ||
      item.fileType ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      item.fileType === "application/vnd.ms-excel" ||
      item.fileType ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      item.fileType === "application/vnd.ms-powerpoint" ||
      item.fileType ===
        "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
      /\.(doc|docx|xls|xlsx|ppt|pptx)$/.test(lowerName)
    );
  };

  // Column resize drag listeners
  useEffect(() => {
    if (!resizingCol) return;

    const handleMove = (e: PointerEvent) => {
      const start = resizeStartRef.current;
      if (!start) return;
      const delta = e.clientX - start.startX;
      if (start.col === "sections") {
        setSectionsWidth(Math.max(150, Math.min(420, start.startWidth + delta)));
      } else {
        setListWidth(Math.max(180, Math.min(480, start.startWidth + delta)));
      }
    };

    const handleUp = () => {
      resizeStartRef.current = null;
      setResizingCol(null);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [resizingCol]);

  const startResize = (col: "sections" | "list", e: React.PointerEvent) => {
    e.preventDefault();
    setColumnsCollapsed(false);
    setHoveredCol(null);
    resizeStartRef.current = {
      col,
      startX: e.clientX,
      startWidth: col === "sections" ? sectionsWidth : listWidth,
    };
    setResizingCol(col);
  };

  const handleImagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    imgPanStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: imgPan.x,
      panY: imgPan.y,
      moved: false,
    };
    setIsImgPanning(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleImagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = imgPanStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!start.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
      start.moved = true;
    }
    setImgPan({
      x: start.panX + dx,
      y: start.panY + dy,
    });
  };

  const handleImagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = imgPanStartRef.current;
    imgPanStartRef.current = null;
    setIsImgPanning(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (start && !start.moved) {
      setColumnsCollapsed(true);
    }
  };

  const fetchSections = async () => {
    try {
      setLoadingSections(true);
      const res = await fetch("/api/library/sections");
      if (!res.ok) throw new Error("Failed to load sections");
      const data: LibrarySection[] = await res.json();
      setSections(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingSections(false);
    }
  };

  const fetchItems = async (sectionId: string) => {
    try {
      setLoadingItems(true);
      const res = await fetch(
        `/api/library/items?sectionId=${encodeURIComponent(sectionId)}`
      );
      if (!res.ok) throw new Error("Failed to load library items");
      const data: LibraryItem[] = await res.json();
      setItems(data);
    } catch (err) {
      console.error(err);
      setItems([]);
    } finally {
      setLoadingItems(false);
    }
  };

  useEffect(() => {
    fetchSections();
  }, []);

  useEffect(() => {
    if (selectedSectionId) {
      fetchItems(selectedSectionId);
      setSelectedItemId(null);
      setItemSearch("");
    } else {
      setItems([]);
      setSelectedItemId(null);
    }
  }, [selectedSectionId]);

  // Load PDF buffer whenever a PDF or convertible Office item is selected
  useEffect(() => {
    setZoom(1);
    setImgPan({ x: 0, y: 0 });
    setPdfPageCount(0);
    setViewerError(null);
    setPdfData(null);

    if (!selectedItem) return;

    const isPdfOrOffice =
      selectedItem.category === "ARTICLES" ||
      selectedItem.fileType === "application/pdf" ||
      selectedItem.fileName.toLowerCase().endsWith(".pdf") ||
      isOfficeFile(selectedItem);

    if (!isPdfOrOffice) return;

    let cancelled = false;
    const controller = new AbortController();
    setViewerLoading(true);

    fetch(`/api/library/stream/${selectedItem.id}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          let message = "Failed to load file";
          try {
            const errData = await res.json();
            if (errData.error) {
              message = errData.details
                ? `${errData.error}: ${errData.details}`
                : errData.error;
            }
          } catch {
            // ignore
          }
          throw new Error(message);
        }
        return res.arrayBuffer();
      })
      .then((buffer) => {
        if (!cancelled) {
          setPdfData(buffer);
          setViewerLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled && err?.name !== "AbortError") {
          setViewerError(err?.message || "Failed to load preview");
          setViewerLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedItem]);

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionName.trim()) return;

    setCreatingSection(true);
    try {
      const res = await fetch("/api/library/sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newSectionName.trim(),
          description: newSectionDesc.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await alert({
          type: "error",
          title: "Could not create section",
          message: data.error || "Please try again.",
        });
        return;
      }

      setSections((prev) =>
        [...prev, data].sort((a, b) => a.name.localeCompare(b.name))
      );
      setSelectedSectionId(data.id);
      setColumnsCollapsed(false);
      setNewSectionName("");
      setNewSectionDesc("");
      setCreateSectionOpen(false);
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingSection(false);
    }
  };

  const openEditSection = (section: LibrarySection) => {
    setEditingSection(section);
    setEditSectionName(section.name);
    setEditSectionDesc(section.description || "");
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSection || !editSectionName.trim()) return;

    setSavingSection(true);
    try {
      const res = await fetch(`/api/library/sections/${editingSection.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editSectionName.trim(),
          description: editSectionDesc.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await alert({
          type: "error",
          title: "Could not update section",
          message: data.error || "Please try again.",
        });
        return;
      }

      setSections((prev) =>
        prev
          .map((s) => (s.id === data.id ? data : s))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setEditingSection(null);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingSection(false);
    }
  };

  const openEditItem = (item: LibraryItem) => {
    setEditingItem(item);
    setEditItemTitle(item.title);
    setEditItemDesc(item.description || "");
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editItemTitle.trim()) return;

    setSavingItem(true);
    try {
      const res = await fetch(`/api/library/items/${editingItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editItemTitle.trim(),
          description: editItemDesc.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await alert({
          type: "error",
          title: "Could not update item",
          message: data.error || "Please try again.",
        });
        return;
      }

      setItems((prev) => prev.map((i) => (i.id === data.id ? data : i)));
      setEditingItem(null);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteSection = (section: LibrarySection) => {
    confirm({
      title: "Delete Section",
      message: `Delete "${section.name}" and all ${section._count?.items ?? 0} file(s) inside it?`,
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/library/sections/${section.id}`, {
            method: "DELETE",
          });
          if (!res.ok) throw new Error("Delete failed");

          setSections((prev) => prev.filter((s) => s.id !== section.id));
          if (selectedSectionId === section.id) {
            setSelectedSectionId(null);
          }
        } catch (err) {
          console.error(err);
          await alert({
            type: "error",
            title: "Error",
            message: "Failed to delete section.",
          });
        }
      },
    });
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !selectedSectionId) return;

    const files = Array.from(fileList);
    const errors: string[] = [];
    const valid: File[] = [];

    for (const rawFile of files) {
      if (!isLibraryFileAllowed(rawFile.name, rawFile.type)) {
        errors.push(`"${rawFile.name}" has an unsupported file type.`);
        continue;
      }
      const file = await compressImageIfNeeded(rawFile);
      if (file.size > LIBRARY_MAX_FILE_SIZE) {
        errors.push(`"${file.name}" exceeds the 10MB limit.`);
      } else {
        valid.push(file);
      }
    }

    if (errors.length > 0) {
      await alert({
        type: "error",
        title: "Upload Error",
        message: errors.join("\n"),
      });
    }

    if (valid.length === 0) return;

    setUploading(true);
    let lastUploadedId: string | null = null;

    try {
      for (const file of valid) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("sectionId", selectedSectionId);

        const res = await fetch("/api/library/items", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          await alert({
            type: "error",
            title: "Upload Failed",
            message: `${file.name}: ${data.error || "Upload failed"}`,
          });
          continue;
        }
        setItems((prev) => [data, ...prev]);
        lastUploadedId = data.id;
        setSections((prev) =>
          prev.map((s) =>
            s.id === selectedSectionId
              ? { ...s, _count: { items: (s._count?.items ?? 0) + 1 } }
              : s
          )
        );
      }

      if (lastUploadedId) {
        setSelectedItemId(lastUploadedId);
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDeleteItem = (item: LibraryItem) => {
    confirm({
      title: "Delete Material",
      message: `Delete "${item.title}"? Any links to this item in cases will also be removed.`,
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/library/items/${item.id}`, {
            method: "DELETE",
          });
          if (!res.ok) throw new Error("Delete failed");

          setItems((prev) => prev.filter((i) => i.id !== item.id));
          setSections((prev) =>
            prev.map((s) =>
              s.id === item.sectionId
                ? { ...s, _count: { items: Math.max(0, (s._count?.items ?? 1) - 1) } }
                : s
            )
          );
          if (selectedItemId === item.id) {
            setSelectedItemId(null);
          }
        } catch (err) {
          console.error(err);
          await alert({
            type: "error",
            title: "Error",
            message: "Failed to delete material.",
          });
        }
      },
    });
  };

  const filteredSections = useMemo(() => {
    const q = sectionSearch.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter((s) => s.name.toLowerCase().includes(q));
  }, [sections, sectionSearch]);

  const groupedItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const filtered = q
      ? items.filter(
          (i) =>
            i.title.toLowerCase().includes(q) ||
            i.fileName.toLowerCase().includes(q)
        )
      : items;

    return {
      ARTICLES: filtered.filter((i) => i.category === "ARTICLES"),
      IMAGES: filtered.filter((i) => i.category === "IMAGES"),
      OTHERS: filtered.filter((i) => i.category === "OTHERS"),
    };
  }, [items, itemSearch]);

  const toggleGroup = (key: "ARTICLES" | "IMAGES" | "OTHERS") => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isSelectedPdf =
    selectedItem &&
    (selectedItem.category === "ARTICLES" ||
      selectedItem.fileType === "application/pdf" ||
      selectedItem.fileName.toLowerCase().endsWith(".pdf") ||
      isOfficeFile(selectedItem));

  const isSelectedImage =
    selectedItem &&
    (selectedItem.category === "IMAGES" ||
      selectedItem.fileType.startsWith("image/"));

  const isSelectedVideo =
    selectedItem && isVideoFile(selectedItem.fileName, selectedItem.fileType);

  const handleDownloadSelected = () => {
    if (!selectedItem) return;
    window.open(`/api/library/stream/${selectedItem.id}?download=1`, "_blank");
  };

  const isSectionsCompact = columnsCollapsed && hoveredCol !== "sections";
  const isListCompact = columnsCollapsed && hoveredCol !== "list";

  const effectiveSectionsWidth = isSectionsCompact ? COLLAPSED_WIDTH : sectionsWidth;
  const effectiveListWidth = isListCompact ? COLLAPSED_WIDTH : listWidth;

  const renderGroup = (
    key: "ARTICLES" | "IMAGES" | "OTHERS",
    label: string,
    icon: React.ReactNode,
    groupItems: LibraryItem[]
  ) => {
    const isExpanded = expandedGroups[key];
    return (
      <div key={key} className="border-b border-border/60 last:border-b-0">
        <button
          type="button"
          onClick={() => toggleGroup(key)}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:bg-muted/60 transition-colors"
        >
          <span className="flex items-center gap-2">
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            {icon}
            {label}
          </span>
          <span className="text-[11px] font-normal px-1.5 py-0.5 rounded bg-muted">
            {groupItems.length}
          </span>
        </button>

        {isExpanded && (
          <div className="pb-1">
            {groupItems.length === 0 ? (
              <p className="px-4 py-2 text-xs text-muted-foreground italic">
                No {label.toLowerCase()} yet
              </p>
            ) : (
              groupItems.map((item) => {
                const active = item.id === selectedItemId;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedItemId(item.id);
                      setColumnsCollapsed(false);
                    }}
                    className={`group w-full text-left px-4 py-2.5 flex items-start gap-2.5 border-l-2 transition-colors cursor-pointer ${
                      active
                        ? "bg-primary/10 border-l-primary text-primary"
                        : "border-l-transparent hover:bg-muted/50"
                    }`}
                  >
                    <div className="mt-0.5 flex-shrink-0">
                      {key === "ARTICLES" ? (
                        <FileText className="h-4 w-4 text-red-500" />
                      ) : key === "IMAGES" ? (
                        <ImageIcon className="h-4 w-4 text-blue-500" />
                      ) : isVideoFile(item.fileName, item.fileType) ? (
                        <Video className="h-4 w-4 text-purple-500" />
                      ) : (
                        <Paperclip className="h-4 w-4 text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate" title={item.title}>
                        {item.title}
                      </p>
                      {item.description && (
                        <p
                          className="text-[11px] text-muted-foreground line-clamp-1"
                          title={item.description}
                        >
                          {item.description}
                        </p>
                      )}
                      <p className="text-[11px] text-muted-foreground/80 truncate">
                        {formatLibraryFileSize(item.fileSize)} &middot; {item.fileName}
                      </p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditItem(item);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-opacity flex-shrink-0"
                        title="Edit heading & description"
                        aria-label={`Edit ${item.title}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`flex h-[calc(100vh-4rem)] w-full overflow-hidden rounded-lg border bg-background shadow-sm ${
        resizingCol ? "select-none cursor-col-resize" : ""
      }`}
    >
      {/* Column 1: Sections (resizable & auto-collapsible) */}
      <aside
        style={{ width: effectiveSectionsWidth }}
        onMouseEnter={() => {
          if (columnsCollapsed) setHoveredCol("sections");
        }}
        onMouseLeave={() => {
          if (hoveredCol === "sections") setHoveredCol(null);
        }}
        className={`flex-shrink-0 border-r flex flex-col bg-muted/20 overflow-hidden ${
          resizingCol ? "" : "transition-[width] duration-200 ease-out"
        }`}
      >
        {isSectionsCompact ? (
          <button
            type="button"
            onClick={() => setColumnsCollapsed(false)}
            className="flex flex-col items-center justify-start py-4 h-full w-full gap-3 hover:bg-muted/50 transition-colors"
            title="Hover or click to expand Sections"
            aria-label="Expand Sections"
          >
            <BookOpen className="h-4 w-4 text-primary flex-shrink-0" />
            <span
              className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground"
              style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
            >
              Sections
            </span>
          </button>
        ) : (
          <>
            <div className="p-3 border-b flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="h-4 w-4 text-primary flex-shrink-0" />
                <h1 className="font-semibold text-sm truncate">Library</h1>
              </div>
              {canManage && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 flex-shrink-0"
                  onClick={() => setCreateSectionOpen(true)}
                  title="New Section"
                  aria-label="New Section"
                >
                  <FolderPlus className="h-4 w-4" />
                </Button>
              )}
            </div>

            <div className="p-2 border-b">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={sectionSearch}
                  onChange={(e) => setSectionSearch(e.target.value)}
                  placeholder="Search sections..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {loadingSections ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground text-xs gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading...
                </div>
              ) : filteredSections.length === 0 ? (
                <div className="text-center py-8 px-3">
                  <p className="text-xs text-muted-foreground mb-3">
                    {sections.length === 0
                      ? canManage
                        ? "No sections yet. Create one (e.g., Ca Cervix, Ca Breast)."
                        : "No library sections have been added yet."
                      : "No matching sections."}
                  </p>
                  {sections.length === 0 && canManage && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setCreateSectionOpen(true)}
                    >
                      <FolderPlus className="h-3.5 w-3.5 mr-1.5" />
                      Add Section
                    </Button>
                  )}
                </div>
              ) : (
                filteredSections.map((section) => {
                  const active = section.id === selectedSectionId;
                  return (
                    <div
                      key={section.id}
                      className={`group flex items-center gap-2 rounded-md px-2.5 py-2 cursor-pointer transition-colors ${
                        active
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "hover:bg-muted text-foreground"
                      }`}
                      onClick={() => {
                        setSelectedSectionId(section.id);
                        setColumnsCollapsed(false);
                      }}
                    >
                      <Folder
                        className={`h-4 w-4 flex-shrink-0 ${
                          active ? "text-primary-foreground" : "text-amber-500"
                        }`}
                      />
                      <span className="text-sm font-medium truncate flex-1">
                        {section.name}
                      </span>
                      <span
                        className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                          active
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-muted-foreground/15 text-muted-foreground"
                        }`}
                      >
                        {section._count?.items ?? 0}
                      </span>
                      {canManage && (
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditSection(section);
                            }}
                            className={`p-0.5 rounded ${
                              active
                                ? "hover:bg-primary-foreground/20 text-primary-foreground"
                                : "hover:bg-muted-foreground/15 text-muted-foreground hover:text-foreground"
                            }`}
                            title="Edit section"
                            aria-label={`Edit ${section.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSection(section);
                            }}
                            className={`p-0.5 rounded ${
                              active
                                ? "hover:bg-primary-foreground/20 text-primary-foreground"
                                : "hover:bg-destructive/10 text-destructive"
                            }`}
                            title="Delete section"
                            aria-label={`Delete ${section.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </aside>

      {/* Resize handle between Sections and Content List / View Pane */}
      {!isSectionsCompact && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sections column"
          onPointerDown={(e) => startResize("sections", e)}
          className="w-1 flex-shrink-0 bg-transparent hover:bg-primary/40 active:bg-primary cursor-col-resize transition-colors -ml-0.5 z-10"
        />
      )}

      {/* Column 2: Content List (resizable & auto-collapsible) */}
      {selectedSection && (
        <>
          <section
            style={{ width: effectiveListWidth }}
            onMouseEnter={() => {
              if (columnsCollapsed) setHoveredCol("list");
            }}
            onMouseLeave={() => {
              if (hoveredCol === "list") setHoveredCol(null);
            }}
            className={`flex-shrink-0 border-r flex flex-col bg-background overflow-hidden ${
              resizingCol ? "" : "transition-[width] duration-200 ease-out"
            }`}
          >
            {isListCompact ? (
              <button
                type="button"
                onClick={() => setColumnsCollapsed(false)}
                className="flex flex-col items-center justify-start py-4 h-full w-full gap-3 hover:bg-muted/50 transition-colors"
                title="Hover or click to expand Contents"
                aria-label="Expand Contents"
              >
                <List className="h-4 w-4 text-primary flex-shrink-0" />
                <span
                  className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground"
                  style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
                >
                  {selectedSection.name}
                </span>
              </button>
            ) : (
              <>
                <div className="p-3 border-b flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2
                      className="font-semibold text-sm truncate"
                      title={selectedSection.name}
                    >
                      {selectedSection.name}
                    </h2>
                    <p className="text-[11px] text-muted-foreground">
                      {items.length} {items.length === 1 ? "item" : "items"}
                    </p>
                  </div>
                  {canManage && (
                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept={LIBRARY_ACCEPT_ATTR}
                        onChange={(e) => handleUploadFiles(e.target.files)}
                        className="hidden"
                      />
                      <Button
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        className="h-8 text-xs"
                      >
                        {uploading ? (
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5 mr-1.5" />
                        )}
                        Upload
                      </Button>
                    </div>
                  )}
                </div>

                <div className="p-2 border-b">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                      placeholder="Filter materials..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto">
                  {loadingItems ? (
                    <div className="flex items-center justify-center py-10 text-muted-foreground text-xs gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading materials...
                    </div>
                  ) : (
                    <>
                      {renderGroup(
                        "ARTICLES",
                        "Articles",
                        <FileText className="h-3.5 w-3.5 text-red-500" />,
                        groupedItems.ARTICLES
                      )}
                      {renderGroup(
                        "IMAGES",
                        "Images",
                        <ImageIcon className="h-3.5 w-3.5 text-blue-500" />,
                        groupedItems.IMAGES
                      )}
                      {renderGroup(
                        "OTHERS",
                        "Others",
                        <Paperclip className="h-3.5 w-3.5 text-slate-500" />,
                        groupedItems.OTHERS
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </section>

          {/* Resize handle between Content List and View Pane */}
          {!isListCompact && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize contents column"
              onPointerDown={(e) => startResize("list", e)}
              className="w-1 flex-shrink-0 bg-transparent hover:bg-primary/40 active:bg-primary cursor-col-resize transition-colors -ml-0.5 z-10"
            />
          )}
        </>
      )}

      {/* Column 3: Content View Pane (expands to >80% when left columns collapse) */}
      <main className="flex-1 min-w-0 flex flex-col bg-muted/30">
        {!selectedSection ? (
          <div
            onClick={() => setColumnsCollapsed(true)}
            className="flex-1 flex flex-col items-center justify-center text-center p-8 text-muted-foreground"
          >
            <BookOpen className="h-12 w-12 mb-3 opacity-40" />
            <h2 className="text-lg font-semibold text-foreground">Educational Library</h2>
            <p className="text-sm mt-1 max-w-sm">
              Select a section on the left to browse Articles, Images, and Others
              {canManage ? " — or create a new section to get started." : "."}
            </p>
          </div>
        ) : !selectedItem ? (
          <div
            onClick={() => setColumnsCollapsed(true)}
            className="flex-1 flex flex-col items-center justify-center text-center p-8 text-muted-foreground"
          >
            <FileText className="h-12 w-12 mb-3 opacity-40" />
            <h2 className="text-base font-semibold text-foreground">{selectedSection.name}</h2>
            <p className="text-sm mt-1 max-w-sm">
              Select an item from the list to preview it here
              {canManage
                ? ", or upload new PDFs, images, documents, or short videos (<10MB)."
                : "."}
            </p>
            {canManage && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                disabled={uploading}
              >
                <Upload className="h-4 w-4 mr-2" />
                Upload Material
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="px-4 py-2.5 border-b bg-background flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="font-semibold text-sm truncate" title={selectedItem.title}>
                    {selectedItem.title}
                  </h3>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground whitespace-nowrap">
                    {selectedItem.category === "ARTICLES"
                      ? "Article"
                      : selectedItem.category === "IMAGES"
                      ? "Image"
                      : "Other"}
                  </span>
                  {isSelectedPdf && pdfPageCount > 0 && (
                    <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                      {pdfPageCount} {pdfPageCount === 1 ? "page" : "pages"}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground truncate">
                  {selectedItem.description ? `${selectedItem.description} · ` : ""}
                  {selectedItem.fileName} &middot; {formatLibraryFileSize(selectedItem.fileSize)}
                </p>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                {(isSelectedPdf || isSelectedImage) && (
                  <>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                      disabled={zoom <= 0.5}
                      title="Zoom Out"
                    >
                      <ZoomOut className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => {
                        setZoom(1);
                        setImgPan({ x: 0, y: 0 });
                      }}
                      disabled={zoom === 1 && imgPan.x === 0 && imgPan.y === 0}
                      title="Reset Zoom & Pan"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() =>
                        setZoom((z) => Math.min(isSelectedPdf ? 3 : 4, z + 0.25))
                      }
                      disabled={zoom >= (isSelectedPdf ? 3 : 4)}
                      title="Zoom In"
                    >
                      <ZoomIn className="h-4 w-4" />
                    </Button>
                  </>
                )}
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  onClick={handleDownloadSelected}
                  title="Download"
                >
                  <Download className="h-4 w-4" />
                </Button>
                {canManage && (
                  <>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => openEditItem(selectedItem)}
                      title="Edit heading & description"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      onClick={() => handleDeleteItem(selectedItem)}
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-hidden flex items-center justify-center">
              {isSelectedPdf ? (
                viewerLoading ? (
                  <div
                    onClick={() => setColumnsCollapsed(true)}
                    className="flex flex-col items-center justify-center w-full h-full gap-2 text-muted-foreground"
                  >
                    <Loader2 className="h-7 w-7 animate-spin" />
                    <span className="text-sm">
                      {isOfficeFile(selectedItem)
                        ? "Converting to PDF..."
                        : "Loading PDF..."}
                    </span>
                  </div>
                ) : viewerError ? (
                  <div className="flex flex-col items-center gap-3 text-center p-6">
                    <X className="h-8 w-8 text-destructive" />
                    <p className="text-sm text-destructive">{viewerError}</p>
                    <Button variant="outline" onClick={handleDownloadSelected}>
                      <Download className="h-4 w-4 mr-2" />
                      Download instead
                    </Button>
                  </div>
                ) : pdfData ? (
                  <PdfCanvasViewer
                    data={pdfData}
                    zoom={zoom}
                    fileName={selectedItem.fileName}
                    onDownload={handleDownloadSelected}
                    onPageCountChange={setPdfPageCount}
                    onPaneClick={() => setColumnsCollapsed(true)}
                  />
                ) : null
              ) : isSelectedImage ? (
                <div
                  onPointerDown={handleImagePointerDown}
                  onPointerMove={handleImagePointerMove}
                  onPointerUp={handleImagePointerUp}
                  onPointerCancel={handleImagePointerUp}
                  className={`w-full h-full overflow-hidden flex items-center justify-center p-6 select-none touch-none ${
                    isImgPanning ? "cursor-grabbing" : "cursor-grab"
                  }`}
                >
                  <img
                    src={`/api/library/stream/${selectedItem.id}`}
                    alt={selectedItem.title}
                    draggable={false}
                    className="max-w-full max-h-full object-contain rounded shadow-sm select-none"
                    style={{
                      transform: `translate(${imgPan.x}px, ${imgPan.y}px) scale(${zoom})`,
                      transformOrigin: "center",
                      transition: isImgPanning ? "none" : "transform 0.12s ease-out",
                    }}
                  />
                </div>
              ) : isSelectedVideo ? (
                <div
                  onClick={() => setColumnsCollapsed(true)}
                  className="w-full h-full flex items-center justify-center p-6"
                >
                  <video
                    key={selectedItem.id}
                    src={`/api/library/stream/${selectedItem.id}`}
                    controls
                    className="max-w-full max-h-full rounded-lg shadow-md bg-black"
                  />
                </div>
              ) : (
                <div
                  onClick={() => setColumnsCollapsed(true)}
                  className="text-center p-8 max-w-sm"
                >
                  <Paperclip className="h-12 w-12 mx-auto mb-3 text-muted-foreground/60" />
                  <p className="font-medium text-sm mb-1">{selectedItem.fileName}</p>
                  <p className="text-xs text-muted-foreground mb-4">
                    Inline preview is not available for this file type. Download to open it on your device.
                  </p>
                  <Button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadSelected();
                    }}
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Download file
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Edit Section Dialog */}
      {canManage && (
        <Dialog
          open={!!editingSection}
          onOpenChange={(open) => {
            if (!open) setEditingSection(null);
          }}
        >
          <DialogContent className="sm:max-w-md">
            <form onSubmit={handleSaveSection}>
              <DialogHeader>
                <DialogTitle>Edit Section</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-section-name">Section Heading</Label>
                  <Input
                    id="edit-section-name"
                    value={editSectionName}
                    onChange={(e) => setEditSectionName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-section-desc">Short Description (optional)</Label>
                  <Input
                    id="edit-section-desc"
                    placeholder="Short description of this section"
                    value={editSectionDesc}
                    onChange={(e) => setEditSectionDesc(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingSection(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={savingSection || !editSectionName.trim()}>
                  {savingSection && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Save
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Item Dialog */}
      {canManage && (
        <Dialog
          open={!!editingItem}
          onOpenChange={(open) => {
            if (!open) setEditingItem(null);
          }}
        >
          <DialogContent className="sm:max-w-md">
            <form onSubmit={handleSaveItem}>
              <DialogHeader>
                <DialogTitle>Edit Content Details</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-item-title">Heading</Label>
                  <Input
                    id="edit-item-title"
                    value={editItemTitle}
                    onChange={(e) => setEditItemTitle(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-item-desc">Short Description (optional)</Label>
                  <Input
                    id="edit-item-desc"
                    placeholder="Brief note about this article, image, or file"
                    value={editItemDesc}
                    onChange={(e) => setEditItemDesc(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingItem(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={savingItem || !editItemTitle.trim()}>
                  {savingItem && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Save
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Create Section Dialog */}
      {canManage && (
        <Dialog open={createSectionOpen} onOpenChange={setCreateSectionOpen}>
          <DialogContent className="sm:max-w-md">
            <form onSubmit={handleCreateSection}>
              <DialogHeader>
                <DialogTitle>Create Library Section</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="section-name">Section Name</Label>
                  <Input
                    id="section-name"
                    placeholder="e.g., Ca Cervix, Ca Breast, Ca Pancreas"
                    value={newSectionName}
                    onChange={(e) => setNewSectionName(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="section-desc">Description (optional)</Label>
                  <Input
                    id="section-desc"
                    placeholder="Short description of this topic"
                    value={newSectionDesc}
                    onChange={(e) => setNewSectionDesc(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateSectionOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={creatingSection || !newSectionName.trim()}>
                  {creatingSection && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Create
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
