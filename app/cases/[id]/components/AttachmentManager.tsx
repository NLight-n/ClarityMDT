"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Upload, X, Trash2, RotateCcw, Eye, Download, BookOpen, Unlink } from "lucide-react";
import { useSession } from "next-auth/react";
import { isCoordinator } from "@/lib/permissions/client";
import { CaseStatus } from "@prisma/client";
import { format } from "date-fns";
import { useAlertContext } from "@/contexts/AlertContext";
import { FileViewerModal, type ViewerAttachment } from "./FileViewerModal";
import { AttachmentThumbnail } from "./AttachmentThumbnail";
import { OpenInWeasisButton } from "./OpenInWeasisButton";
import { LibraryPickerDialog, type LibraryItemOption } from "./LibraryPickerDialog";
import { compressImageIfNeeded } from "@/lib/utils/compressImage";

// File validation constants (matching API route)
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_FILE_TYPES = [
  // Images
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  // PDF
  "application/pdf",
  // Word documents
  "application/msword", // .doc
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", // .docx
  // Excel documents
  "application/vnd.ms-excel", // .xls
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", // .xlsx
  // PowerPoint documents
  "application/vnd.ms-powerpoint", // .ppt
  "application/vnd.openxmlformats-officedocument.presentationml.presentation", // .pptx
  // Text & Data
  "text/plain",
  "text/csv",
  // JSON (for DICOM manifests)
  "application/json",
];

const ALLOWED_EXTENSIONS = [
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg",
  ".pdf",
  ".doc", ".docx",
  ".xls", ".xlsx",
  ".ppt", ".pptx",
  ".txt", ".csv",
  ".json",
  ".dcm",
];

interface Attachment {
  id: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  storageKey: string;
  isDicomBundle?: boolean;
  createdAt: string;
}

interface AttachmentManagerProps {
  caseId: string;
  caseStatus: CaseStatus;
  caseCreatedById: string;
  initialAttachments?: Attachment[];
  onUpdate?: () => void;
  isEditing?: boolean;
  setIsEditing?: (editing: boolean) => void;
  onStagedFilesChange?: (files: File[], filesToDelete: string[]) => void;
}

export function AttachmentManager({
  caseId,
  caseStatus,
  caseCreatedById,
  initialAttachments = [],
  onUpdate,
  isEditing: externalIsEditing,
  setIsEditing: setExternalIsEditing,
  onStagedFilesChange,
}: AttachmentManagerProps) {
  const { data: session } = useSession();
  const { alert } = useAlertContext();
  const [attachments, setAttachments] = useState<Attachment[]>(initialAttachments);
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [filesToDelete, setFilesToDelete] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [viewerModalOpen, setViewerModalOpen] = useState(false);
  const [viewingItem, setViewingItem] = useState<ViewerAttachment | null>(null);
  const [libraryLinks, setLibraryLinks] = useState<any[]>([]);
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [canEditPermission, setCanEditPermission] = useState(false);
  const userId = session?.user?.id;
  const userRole = session?.user?.role;
  const userDepartmentId = session?.user?.departmentId ?? null;

  const user = userId && userRole
    ? {
      id: userId,
      role: userRole,
      departmentId: userDepartmentId,
    }
    : null;

  const isCreator = user?.id === caseCreatedById;

  useEffect(() => {
    const checkEditPermission = async () => {
      if (!user) {
        setCanEditPermission(false);
        return;
      }

      if (isCoordinator(user) || isCreator) {
        setCanEditPermission(true);
        return;
      }

      try {
        const response = await fetch(`/api/cases/${caseId}/permissions?type=edit`);
        if (response.ok) {
          const data = await response.json();
          setCanEditPermission(!!data.canEdit);
        } else {
          setCanEditPermission(false);
        }
      } catch (error) {
        console.error("Error checking attachment edit permissions:", error);
        setCanEditPermission(false);
      }
    };

    checkEditPermission();
  }, [caseId, isCreator, userId, userRole, userDepartmentId]);

  // Load linked Library content for this case
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/cases/${caseId}/library-links`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!cancelled) {
          setLibraryLinks(Array.isArray(data) ? data : []);
        }
      })
      .catch((err) => {
        console.error("Error fetching linked library items:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  const handleLinkLibraryItem = async (item: LibraryItemOption) => {
    try {
      const res = await fetch(`/api/cases/${caseId}/library-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ libraryItemId: item.id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        await alert({
          type: "error",
          title: "Link Failed",
          message: data.error || "Could not link library item.",
        });
        return;
      }
      const created = await res.json();
      setLibraryLinks((prev) => {
        if (prev.some((l) => l.libraryItemId === created.libraryItemId)) return prev;
        return [created, ...prev];
      });
    } catch (err) {
      console.error("Error linking library item:", err);
    }
  };

  const handleUnlinkLibraryItem = async (libraryItemId: string) => {
    try {
      const res = await fetch(
        `/api/cases/${caseId}/library-links?libraryItemId=${encodeURIComponent(libraryItemId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to unlink");
      setLibraryLinks((prev) => prev.filter((l) => l.libraryItemId !== libraryItemId));
    } catch (err) {
      console.error("Error unlinking library item:", err);
    }
  };

  // Check if editing is allowed based on status
  const canEditByStatus = 
    caseStatus === CaseStatus.DRAFT ||
    caseStatus === CaseStatus.SUBMITTED ||
    caseStatus === CaseStatus.PENDING ||
    caseStatus === CaseStatus.RESUBMITTED;
  
  const canEdit = !!canEditPermission && canEditByStatus;
  
  // Use external edit mode if provided, otherwise attachments are always editable when canEdit is true
  const isEditing = externalIsEditing !== undefined ? externalIsEditing : canEdit;
  
  // Notify parent of staged files changes (only when they actually change)
  const prevStagedFilesRef = useRef<string>();
  const prevFilesToDeleteRef = useRef<string>();
  
  useEffect(() => {
    const stagedFilesStr = JSON.stringify(stagedFiles.map(f => ({ name: f.name, size: f.size })));
    const filesToDeleteStr = JSON.stringify(filesToDelete);
    
    if (prevStagedFilesRef.current !== stagedFilesStr || prevFilesToDeleteRef.current !== filesToDeleteStr) {
      prevStagedFilesRef.current = stagedFilesStr;
      prevFilesToDeleteRef.current = filesToDeleteStr;
      onStagedFilesChange?.(stagedFiles, filesToDelete);
        }
  }, [stagedFiles, filesToDelete]); // Removed onStagedFilesChange from dependencies

  // Use ref to track previous initialAttachments to avoid infinite loops
  const prevInitialAttachmentsRef = useRef<string>();

  // Load attachments when initialAttachments change
  useEffect(() => {
    const initialAttachmentsStr = JSON.stringify(initialAttachments);
    if (prevInitialAttachmentsRef.current !== initialAttachmentsStr) {
      prevInitialAttachmentsRef.current = initialAttachmentsStr;
    setAttachments(initialAttachments);
    }
  }, [initialAttachments]);

  const validateFile = (file: File): string | null => {
    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      const maxSizeMB = MAX_FILE_SIZE / 1024 / 1024;
      return `File "${file.name}" exceeds maximum allowed size of ${maxSizeMB}MB`;
    }

    // Validate file type
    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    const isTypeAllowed = ALLOWED_FILE_TYPES.includes(file.type) || ALLOWED_EXTENSIONS.includes(ext);
    if (!isTypeAllowed) {
      const allowedTypes = [
        "Images (JPEG, PNG, GIF, WebP)",
        "PDF",
        "Word documents (.doc, .docx)",
        "Excel documents (.xls, .xlsx)",
        "PowerPoint documents (.ppt, .pptx)",
        "Text / CSV (.txt, .csv)",
      ].join(", ");
      return `File type not supported for "${file.name}". Allowed types: ${allowedTypes}`;
    }

    return null; // File is valid
  };

  const handleFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const validFiles: File[] = [];
    const errors: string[] = [];

    // Compress images client-side first, then validate each file
    for (const rawFile of Array.from(files)) {
      const ext = "." + rawFile.name.split(".").pop()?.toLowerCase();
      const isTypeAllowed =
        ALLOWED_FILE_TYPES.includes(rawFile.type) || ALLOWED_EXTENSIONS.includes(ext);
      if (!isTypeAllowed) {
        const error = validateFile(rawFile);
        if (error) errors.push(error);
        continue;
      }
      const file = await compressImageIfNeeded(rawFile);
      const error = validateFile(file);
      if (error) {
        errors.push(error);
      } else {
        validFiles.push(file);
      }
    }

    // Show errors if any
    if (errors.length > 0) {
      // Show all errors in a single alert
      await alert({
        type: "error",
        title: "File Upload Error",
        message: errors.join("\n\n"),
      });
    }

    // Only add valid files to staged files
    if (validFiles.length > 0) {
      setStagedFiles((prev) => [...prev, ...validFiles]);
    }
  };



  const handleDelete = (attachmentId: string) => {
    // Mark for deletion instead of deleting immediately
    setFilesToDelete((prev) => [...prev, attachmentId]);
        setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
  };

  const handleRemoveStagedFile = (index: number) => {
    setStagedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUndoDelete = (attachmentId: string) => {
    setFilesToDelete((prev) => prev.filter((id) => id !== attachmentId));
    // Restore attachment from initialAttachments
    const attachment = initialAttachments.find((a) => a.id === attachmentId);
    if (attachment) {
      setAttachments((prev) => [...prev, attachment]);
      }
  };

  // Reset staged changes when edit mode is cancelled
  const prevIsEditingRef = useRef<boolean | null | undefined>();
  useEffect(() => {
    // Only reset when transitioning from editing to not editing
    if (prevIsEditingRef.current === true && !isEditing && externalIsEditing !== undefined) {
      setStagedFiles([]);
      setFilesToDelete([]);
      setAttachments(initialAttachments);
      onStagedFilesChange?.([], []);
    }
    prevIsEditingRef.current = isEditing;
  }, [isEditing, externalIsEditing]); // Removed initialAttachments and onStagedFilesChange from dependencies

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isEditing) {
      setIsDragging(true);
    }
  }, [isEditing]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (isEditing && e.dataTransfer.files) {
      const files = e.dataTransfer.files;
      handleFileSelect(files);
    }
  }, [isEditing]);

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  const handleDownload = (attachment: Attachment) => {
    if (attachment.isDicomBundle) {
      window.open(`/api/dicom-download/${attachment.id}`, "_blank");
    } else {
      window.open(`/api/attachments/file/${attachment.id}`, "_blank");
    }
  };

  const handleView = (attachment: Attachment) => {
    setViewingItem({
      id: attachment.id,
      fileName: attachment.fileName,
      fileType: attachment.fileType,
    });
    setViewerModalOpen(true);
  };

  const handleViewLibraryItem = (item: any) => {
    setViewingItem({
      id: `lib-${item.id}`,
      fileName: item.title || item.fileName,
      fileType: item.fileType,
      streamUrl: `/api/library/stream/${item.id}`,
      downloadUrl: `/api/library/stream/${item.id}?download=1`,
    });
    setViewerModalOpen(true);
  };

  const viewableAttachments: ViewerAttachment[] = [
    ...attachments
      .filter((a) => !a.isDicomBundle && !filesToDelete.includes(a.id))
      .map((a) => ({
        id: a.id,
        fileName: a.fileName,
        fileType: a.fileType,
      })),
    ...libraryLinks
      .filter((l) => l.libraryItem)
      .map((l) => ({
        id: `lib-${l.libraryItem.id}`,
        fileName: l.libraryItem.title || l.libraryItem.fileName,
        fileType: l.libraryItem.fileType,
        streamUrl: `/api/library/stream/${l.libraryItem.id}`,
        downloadUrl: `/api/library/stream/${l.libraryItem.id}?download=1`,
      })),
  ];


  return (
    <>
    <TooltipProvider>
      <Card>
        <CardHeader className="pt-3 pb-2 flex flex-row items-center justify-between gap-2 space-y-0">
          <CardTitle>Attachments</CardTitle>
          {isEditing && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLibraryPickerOpen(true)}
              className="h-8 text-xs"
            >
              <BookOpen className="h-3.5 w-3.5 mr-1.5" />
              Link from Library
            </Button>
          )}
        </CardHeader>
        <CardContent className="pt-2 pb-3 space-y-4">
        {isEditing && (
          <div className="flex flex-col gap-4">
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
              isDragging
                ? "border-primary bg-primary/5"
                : "border-muted-foreground/25 hover:border-muted-foreground/50 hover:bg-accent/50"
            }`}
          >
            <input
              type="file"
              id="file-upload"
              multiple
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
              onChange={(e) => handleFileSelect(e.target.files)}
              className="hidden"
              disabled={!isEditing}
            />
            <label htmlFor="file-upload" className="cursor-pointer">
              <div className="flex flex-col items-center gap-2">
                <Upload className="h-8 w-8" />
                <div>
                  <span className="text-sm font-medium">
                    Click to upload or drag and drop files
                  </span>
                  <p className="text-xs text-muted-foreground mt-1">
                    Images, PDF, Word, Excel, PowerPoint (max 10MB)
                  </p>
                </div>
              </div>
            </label>
          </div>


          </div>
        )}

        {/* Staged files (to be uploaded) */}
        {stagedFiles.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">New files (will be uploaded on save):</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {stagedFiles.map((file, index) => (
                <div
                  key={`staged-${index}`}
                  className="relative group border rounded-lg p-2 bg-blue-50 border-blue-200"
                >
                  <div className="flex flex-col items-center gap-2">
                    <AttachmentThumbnail
                      file={file}
                      fileName={file.name}
                      fileType={file.type}
                      className="w-full aspect-[4/3]"
                    />
                    <div className="w-full text-center px-1">
                      <p className="text-xs font-medium truncate" title={file.name}>
                        {file.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatFileSize(file.size)}
                      </p>
                    </div>
                  </div>
                  {isEditing && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveStagedFile(index);
                      }}
                      className="absolute top-2 right-2 bg-background/85 hover:bg-background opacity-0 group-hover:opacity-100 transition-opacity h-7 w-7 rounded-full shadow-sm"
                    >
                      <X className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Existing attachments */}
        {attachments.length === 0 && stagedFiles.length === 0 && libraryLinks.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            No attachments yet
          </p>
        ) : (
          attachments.length > 0 && (
          <div className="space-y-2">
              {stagedFiles.length > 0 && <p className="text-xs font-medium text-muted-foreground">Existing attachments:</p>}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {attachments.map((attachment) => {
                  const isMarkedForDelete = filesToDelete.includes(attachment.id);
                  return (
              <div
                key={attachment.id}
                onClick={() => {
                  if (!isMarkedForDelete && !attachment.isDicomBundle) {
                    handleView(attachment);
                  }
                }}
                className={`relative group border rounded-lg p-2 transition-colors ${
                  isMarkedForDelete
                    ? "bg-red-50 border-red-200 opacity-60"
                    : !attachment.isDicomBundle
                    ? "hover:border-primary/50 hover:bg-accent/50 cursor-pointer"
                    : "hover:bg-accent/50"
                }`}
              >
                <div className="flex flex-col items-center gap-2">
                  <div className="relative w-full">
                    <AttachmentThumbnail
                      attachmentId={attachment.id}
                      fileName={attachment.fileName}
                      fileType={attachment.fileType}
                      isDicomBundle={attachment.isDicomBundle}
                      className="w-full aspect-[4/3]"
                    />
                    {!isMarkedForDelete && (
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="secondary"
                              size="icon"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownload(attachment);
                              }}
                              className="h-7 w-7 rounded-full shadow-sm bg-background/90 hover:bg-background border border-border/60"
                              aria-label={`Download ${attachment.fileName}`}
                            >
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>Download</p>
                          </TooltipContent>
                        </Tooltip>
                        {isEditing && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="secondary"
                                size="icon"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(attachment.id);
                                }}
                                className="h-7 w-7 rounded-full shadow-sm bg-background/90 hover:bg-background border border-border/60 text-destructive hover:text-destructive"
                                aria-label={`Delete ${attachment.fileName}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Delete</p>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="w-full text-center px-1">
                    <p className="text-xs font-medium truncate" title={attachment.fileName}>
                      {attachment.isDicomBundle ? (attachment.fileName.replace("_manifest.json", "")) : attachment.fileName}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatFileSize(attachment.fileSize)}
                    </p>
                  </div>
                  {!isMarkedForDelete && attachment.isDicomBundle && (
                    <div className="flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="default"
                            size="icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              window.open(`/ohif-viewer/viewer?url=/api/dicom-manifest/${attachment.id}`, "_blank");
                            }}
                            className="h-7 w-7 bg-blue-600 hover:bg-blue-700"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>Open in OHIF Viewer</p>
                        </TooltipContent>
                      </Tooltip>
                      <OpenInWeasisButton attachmentId={attachment.id} variant="icon" />
                    </div>
                  )}
                </div>
                      {isEditing && isMarkedForDelete && (
                  <Button
                    variant="ghost"
                    size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUndoDelete(attachment.id);
                          }}
                          className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity h-6 w-6"
                        >
                          <RotateCcw className="h-3 w-3 text-green-600" />
                  </Button>
                )}
              </div>
                  );
                })}
              </div>
          </div>
          )
        )}

        {/* Linked Library Content */}
        {libraryLinks.length > 0 && (
          <div className="space-y-2 pt-2 border-t">
            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5" />
              Linked Library Content
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {libraryLinks.map((link) => {
                const item = link.libraryItem;
                if (!item) return null;
                return (
                  <div
                    key={link.id}
                    onClick={() => handleViewLibraryItem(item)}
                    className="relative group border rounded-lg p-2 transition-colors hover:border-primary/50 hover:bg-accent/50 cursor-pointer"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <div className="relative w-full">
                        <AttachmentThumbnail
                          streamUrl={`/api/library/stream/${item.id}`}
                          fileName={item.fileName}
                          fileType={item.fileType}
                          className="w-full aspect-[4/3]"
                        />
                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="secondary"
                                size="icon"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  window.open(`/api/library/stream/${item.id}?download=1`, "_blank");
                                }}
                                className="h-7 w-7 rounded-full shadow-sm bg-background/90 hover:bg-background border border-border/60"
                                aria-label={`Download ${item.title}`}
                              >
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Download</p>
                            </TooltipContent>
                          </Tooltip>
                          {isEditing && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="secondary"
                                  size="icon"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleUnlinkLibraryItem(item.id);
                                  }}
                                  className="h-7 w-7 rounded-full shadow-sm bg-background/90 hover:bg-background border border-border/60 text-destructive hover:text-destructive"
                                  aria-label={`Unlink ${item.title}`}
                                >
                                  <Unlink className="h-3.5 w-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>Unlink from case</p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </div>
                      <div className="w-full text-center px-1">
                        <p className="text-xs font-medium truncate" title={item.title}>
                          {item.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {item.section?.name || "Library"} &middot; {formatFileSize(item.fileSize)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
    </TooltipProvider>
    <LibraryPickerDialog
      open={libraryPickerOpen}
      onOpenChange={setLibraryPickerOpen}
      linkedItemIds={libraryLinks.map((l) => l.libraryItemId)}
      onLink={handleLinkLibraryItem}
    />
    {viewingItem && (
      <FileViewerModal
        open={viewerModalOpen}
        onOpenChange={setViewerModalOpen}
        attachmentId={viewingItem.id}
        fileName={viewingItem.fileName}
        fileType={viewingItem.fileType}
        streamUrl={viewingItem.streamUrl}
        downloadUrl={viewingItem.downloadUrl}
        attachments={viewableAttachments}
        onNavigate={(next: ViewerAttachment) => setViewingItem(next)}
      />
    )}
    </>
  );
}
