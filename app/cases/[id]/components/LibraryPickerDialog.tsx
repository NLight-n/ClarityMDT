"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  Check,
  FileText,
  Folder,
  Image as ImageIcon,
  Link2,
  Loader2,
  Paperclip,
  Search,
  Video,
} from "lucide-react";
import { formatLibraryFileSize, isVideoFile } from "@/lib/library/constants";

interface LibrarySection {
  id: string;
  name: string;
  _count?: { items: number };
}

export interface LibraryItemOption {
  id: string;
  sectionId: string;
  title: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  category: "ARTICLES" | "IMAGES" | "OTHERS";
  section?: { id: string; name: string };
}

interface LibraryPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  linkedItemIds: string[];
  onLink: (item: LibraryItemOption) => Promise<void>;
}

export function LibraryPickerDialog({
  open,
  onOpenChange,
  linkedItemIds,
  onLink,
}: LibraryPickerDialogProps) {
  const [sections, setSections] = useState<LibrarySection[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [items, setItems] = useState<LibraryItemOption[]>([]);
  const [loadingSections, setLoadingSections] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [search, setSearch] = useState("");
  const [linkingId, setLinkingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoadingSections(true);
    fetch("/api/library/sections")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        setSections(Array.isArray(data) ? data : []);
      })
      .finally(() => setLoadingSections(false));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setLoadingItems(true);
    const params = new URLSearchParams();
    if (selectedSectionId) params.set("sectionId", selectedSectionId);
    if (search.trim()) params.set("search", search.trim());

    fetch(`/api/library/items?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        setItems(Array.isArray(data) ? data : []);
      })
      .finally(() => setLoadingItems(false));
  }, [open, selectedSectionId, search]);

  const linkedSet = useMemo(() => new Set(linkedItemIds), [linkedItemIds]);

  const handleLinkClick = async (item: LibraryItemOption) => {
    setLinkingId(item.id);
    try {
      await onLink(item);
    } finally {
      setLinkingId(null);
    }
  };

  const renderIcon = (item: LibraryItemOption) => {
    if (item.category === "ARTICLES") {
      return <FileText className="h-4 w-4 text-red-500 flex-shrink-0" />;
    }
    if (item.category === "IMAGES") {
      return <ImageIcon className="h-4 w-4 text-blue-500 flex-shrink-0" />;
    }
    if (isVideoFile(item.fileName, item.fileType)) {
      return <Video className="h-4 w-4 text-purple-500 flex-shrink-0" />;
    }
    return <Paperclip className="h-4 w-4 text-slate-500 flex-shrink-0" />;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[95vw] h-[75vh] p-0 flex flex-col">
        <DialogHeader className="px-6 py-4 border-b">
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            Link Content from Library
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 flex overflow-hidden">
          {/* Sections list */}
          <div className="w-52 border-r bg-muted/20 overflow-y-auto p-2 space-y-0.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => setSelectedSectionId(null)}
              className={`w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-md text-sm transition-colors ${
                selectedSectionId === null
                  ? "bg-primary text-primary-foreground font-medium"
                  : "hover:bg-muted"
              }`}
            >
              <BookOpen className="h-4 w-4 flex-shrink-0" />
              <span className="truncate">All Sections</span>
            </button>
            {loadingSections ? (
              <div className="flex items-center justify-center py-4 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
            ) : (
              sections.map((section) => (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setSelectedSectionId(section.id)}
                  className={`w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-md text-sm transition-colors ${
                    selectedSectionId === section.id
                      ? "bg-primary text-primary-foreground font-medium"
                      : "hover:bg-muted"
                  }`}
                >
                  <Folder className="h-4 w-4 flex-shrink-0" />
                  <span className="truncate flex-1">{section.name}</span>
                  <span className="text-[11px] opacity-75">
                    {section._count?.items ?? 0}
                  </span>
                </button>
              ))
            )}
          </div>

          {/* Items list */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="p-3 border-b">
              <div className="relative">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search articles, images, or files..."
                  className="pl-9 h-9"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y">
              {loadingItems ? (
                <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading library items...
                </div>
              ) : items.length === 0 ? (
                <div className="text-center py-12 px-6 text-sm text-muted-foreground">
                  No library materials found. Upload materials in the Library section first.
                </div>
              ) : (
                items.map((item) => {
                  const isLinked = linkedSet.has(item.id);
                  const isLinking = linkingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {renderIcon(item)}
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate" title={item.title}>
                            {item.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {item.section?.name || "Library"} &middot;{" "}
                            {formatLibraryFileSize(item.fileSize)} &middot; {item.fileName}
                          </p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={isLinked ? "secondary" : "default"}
                        disabled={isLinked || isLinking}
                        onClick={() => handleLinkClick(item)}
                        className="flex-shrink-0"
                      >
                        {isLinking ? (
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        ) : isLinked ? (
                          <Check className="h-3.5 w-3.5 mr-1.5" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5 mr-1.5" />
                        )}
                        {isLinked ? "Linked" : "Link"}
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
