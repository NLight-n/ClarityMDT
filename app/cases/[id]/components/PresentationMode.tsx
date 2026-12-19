"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { X, Moon, Sun, MonitorPlay, Download, Folder, List, Loader2, BookOpen } from "lucide-react";
import { RichTextEditor } from "@/components/editors/RichTextEditor";
import { format } from "date-fns";
import { FileViewerModal, type ViewerAttachment } from "./FileViewerModal";
import { AttachmentThumbnail } from "./AttachmentThumbnail";
import { OpenInWeasisButton } from "./OpenInWeasisButton";

interface PresentationModeProps {
  caseData: any;
  onClose: () => void;
}

export function PresentationMode({ caseData, onClose }: PresentationModeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isDark, setIsDark] = useState(false);
  const [viewerModalOpen, setViewerModalOpen] = useState(false);
  const [viewingAttachment, setViewingAttachment] = useState<any | null>(null);
  const [activeCaseData, setActiveCaseData] = useState<any>(caseData);
  const [listOpen, setListOpen] = useState(false);
  const [meetingCases, setMeetingCases] = useState<any[]>([]);
  const [loadingCases, setLoadingCases] = useState(false);
  const [switchingCaseId, setSwitchingCaseId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setActiveCaseData(caseData);
  }, [caseData]);

  const meetingId = activeCaseData?.assignedMeetingId || activeCaseData?.assignedMeeting?.id || null;

  // Fetch the case list for the current case's MDT meeting
  useEffect(() => {
    if (!meetingId) {
      setMeetingCases([]);
      return;
    }

    let cancelled = false;
    setLoadingCases(true);
    fetch(`/api/cases?meetingId=${encodeURIComponent(meetingId)}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!cancelled) {
          setMeetingCases(Array.isArray(data) ? data : []);
          setLoadingCases(false);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch meeting cases:", err);
        if (!cancelled) {
          setMeetingCases([]);
          setLoadingCases(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [meetingId]);

  const handleOpenListHover = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setListOpen(true);
  };

  const handleCloseListHover = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = setTimeout(() => {
      setListOpen(false);
    }, 180);
  };

  const handleSelectCase = async (selectedId: string) => {
    if (selectedId === activeCaseData?.id) {
      setListOpen(false);
      return;
    }

    setSwitchingCaseId(selectedId);
    try {
      const response = await fetch(`/api/cases/${encodeURIComponent(selectedId)}`);
      if (!response.ok) {
        throw new Error("Failed to load case details");
      }
      const nextCase = await response.json();
      setViewerModalOpen(false);
      setViewingAttachment(null);
      setActiveCaseData(nextCase);
      setListOpen(false);
      containerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error("Error switching case in presentation mode:", err);
    } finally {
      setSwitchingCaseId(null);
    }
  };

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const elem = document.documentElement;
    if (elem && elem.requestFullscreen) {
      elem.requestFullscreen().catch(() => {
        // Silently catch exceptions to prevent console noise on restricted user gesture events
      });
    }

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        onCloseRef.current();
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(console.error);
      }
    };
  }, []);

  const toggleTheme = () => setIsDark(!isDark);

  const handleOpenOHIF = (url: string) => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(console.error);
    }
    // onClose is triggered natively by fullscreenchange via the effect above
    window.open(url, "_blank");
  };

  const handleViewAttachment = (attachment: any) => {
    setViewingAttachment(attachment);
    setViewerModalOpen(true);
  };

  const handleDownloadAttachment = (e: React.MouseEvent, attachment: any) => {
    e.stopPropagation();
    window.open(`/api/attachments/file/${attachment.id}`, "_blank");
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  // Colors
  const bgClass = isDark ? "bg-slate-950 text-slate-50" : "bg-slate-50 text-slate-900";
  const cardClass = isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200";
  const textMutedClass = isDark ? "text-slate-400" : "text-slate-500";
  const proseClass = isDark ? "prose-invert" : "";

  // Data aggregations
  const nonBundleAttachments = activeCaseData.attachments?.filter((a: any) => !a.isDicomBundle) || [];
  const dicomBundles = activeCaseData.attachments?.filter((a: any) => a.isDicomBundle) || [];
  const libraryLinks = activeCaseData.libraryLinks || [];
  const webLinks = activeCaseData.links || [];

  const allViewableItems: ViewerAttachment[] = [
    ...nonBundleAttachments.map((a: any) => ({
      id: a.id,
      fileName: a.fileName,
      fileType: a.fileType,
    })),
    ...libraryLinks
      .filter((l: any) => l.libraryItem)
      .map((l: any) => ({
        id: `lib-${l.libraryItem.id}`,
        fileName: l.libraryItem.title || l.libraryItem.fileName,
        fileType: l.libraryItem.fileType,
        streamUrl: `/api/library/stream/${l.libraryItem.id}`,
        downloadUrl: `/api/library/stream/${l.libraryItem.id}?download=1`,
      })),
  ];

  const presentationContent = (
    <div 
      ref={containerRef} 
      className={`fixed inset-0 z-50 overflow-y-auto w-full h-full pb-20 transition-colors duration-200 ${bgClass} ${isDark ? 'dark' : ''}`}
    >
      <div className="sticky top-0 z-30 p-4 border-b flex items-center justify-between shadow-sm backdrop-blur-md bg-background/85 max-w-7xl mx-auto w-full">
        <div className="flex items-center gap-3 relative">
          <div
            className="relative"
            onMouseEnter={handleOpenListHover}
            onMouseLeave={handleCloseListHover}
          >
            <Button
              variant={isDark ? "secondary" : "outline"}
              size="icon"
              onClick={() => setListOpen((prev) => !prev)}
              title="MDT Case List"
              aria-label="MDT Case List"
              aria-expanded={listOpen}
            >
              <List className="w-5 h-5" />
            </Button>

            {listOpen && (
              <div
                className={`absolute left-0 top-full mt-2 w-[22rem] sm:w-[28rem] max-h-[70vh] overflow-y-auto rounded-xl border shadow-xl z-40 ${cardClass}`}
              >
                {loadingCases ? (
                  <div className="flex items-center justify-center py-6 gap-2 text-sm text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading cases...</span>
                  </div>
                ) : !meetingId ? (
                  <div className={`px-4 py-5 text-sm text-center ${textMutedClass}`}>
                    No MDT meeting assigned to this case.
                  </div>
                ) : meetingCases.length === 0 ? (
                  <div className={`px-4 py-5 text-sm text-center ${textMutedClass}`}>
                    No cases found for this MDT.
                  </div>
                ) : (
                  <>
                    {activeCaseData?.assignedMeeting?.date && (
                      <div className="px-4 py-2.5 border-b border-border/60 font-bold text-sm sticky top-0 bg-inherit backdrop-blur-sm">
                        {format(new Date(activeCaseData.assignedMeeting.date), "MMM d, yyyy")}
                      </div>
                    )}
                    <ol className="divide-y divide-border/50">
                      {meetingCases.map((c: any, idx: number) => {
                        const isActive = c.id === activeCaseData.id;
                        const isLoadingThis = switchingCaseId === c.id;
                        return (
                          <li key={c.id}>
                            <button
                              type="button"
                              onClick={() => handleSelectCase(c.id)}
                              className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors ${
                                isActive
                                  ? "bg-primary/10 text-primary font-semibold"
                                  : "hover:bg-black/5 dark:hover:bg-white/5"
                              }`}
                            >
                              <span className="text-xs font-semibold opacity-70 w-5 flex-shrink-0">
                                {idx + 1}.
                              </span>
                              <span className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm">
                                <span className="font-semibold truncate">{c.patientName}</span>
                                <span className={`text-xs ${isActive ? "text-primary/80" : textMutedClass}`}>
                                  {c.age}/{c.gender}
                                </span>
                                <span className={`text-xs ${isActive ? "text-primary/80" : textMutedClass}`}>
                                  {c.mrn || "—"}
                                </span>
                                <span className={`text-xs truncate ${isActive ? "text-primary/80" : textMutedClass}`}>
                                  {c.presentingDepartment?.name || "—"}
                                </span>
                              </span>
                              {isLoadingThis && <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />}
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </>
                )}
              </div>
            )}
          </div>

          <MonitorPlay className="w-6 h-6 text-primary" />
          <h1 className="text-xl font-bold">Presentation Mode</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant={isDark ? "secondary" : "outline"} size="icon" onClick={toggleTheme} title="Toggle Light/Dark Theme">
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>
          <Button variant={isDark ? "secondary" : "outline"} size="icon" onClick={() => document.exitFullscreen()} title="Exit Presentation">
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto mt-8 space-y-8 px-6">
        
        {/* 1. Header Summary / Patient Details */}
        <div className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            <div>
              <p className={`text-sm tracking-wide uppercase font-semibold ${textMutedClass}`}>Patient Name</p>
              <p className="text-2xl font-bold mt-1">{activeCaseData.patientName}</p>
            </div>
            <div>
              <p className={`text-sm tracking-wide uppercase font-semibold ${textMutedClass}`}>Age / Gender</p>
              <p className="text-xl font-medium mt-1">{activeCaseData.age} / {activeCaseData.gender}</p>
            </div>
            <div>
              <p className={`text-sm tracking-wide uppercase font-semibold ${textMutedClass}`}>MRN</p>
              <p className="text-xl font-medium mt-1">{activeCaseData.mrn || "—"}</p>
            </div>
            <div>
              <p className={`text-sm tracking-wide uppercase font-semibold ${textMutedClass}`}>Department</p>
              <p className="text-xl font-medium mt-1">{activeCaseData.presentingDepartment?.name || "—"}</p>
            </div>
          </div>
        </div>

        {/* 2. Clinical Details */}
        {activeCaseData.clinicalDetails?.content?.length > 0 && (
          <div className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
            <h2 className="text-xl font-bold mb-4 pb-2 border-b border-border/50">Clinical Details</h2>
            <div className={`prose max-w-none ${proseClass}`}>
              <RichTextEditor key={`clinical-${activeCaseData.id}`} content={activeCaseData.clinicalDetails} editable={false} caseId={activeCaseData.id} imageType="clinical" />
            </div>
          </div>
        )}

        {/* 3. Radiology Findings */}
        {activeCaseData.radiologyFindings?.content?.length > 0 && (
          <div className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
            <h2 className="text-xl font-bold mb-4 pb-2 border-b border-border/50">Radiology Findings</h2>
            <div className={`prose max-w-none ${proseClass}`}>
              <RichTextEditor key={`radiology-${activeCaseData.id}`} content={activeCaseData.radiologyFindings} editable={false} caseId={activeCaseData.id} imageType="radiology" />
            </div>
          </div>
        )}

        {/* 4. Pathology Findings */}
        {activeCaseData.pathologyFindings?.content?.length > 0 && (
          <div className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
            <h2 className="text-xl font-bold mb-4 pb-2 border-b border-border/50">Pathology Findings</h2>
            <div className={`prose max-w-none ${proseClass}`}>
              <RichTextEditor key={`pathology-${activeCaseData.id}`} content={activeCaseData.pathologyFindings} editable={false} caseId={activeCaseData.id} imageType="pathology" />
            </div>
          </div>
        )}

        {/* 5. Diagnosis Stage */}
        {activeCaseData.diagnosisStage && (
          <div className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
            <h2 className="text-xl font-bold mb-4">Diagnosis Stage</h2>
            <div className="whitespace-pre-wrap text-lg leading-relaxed">{activeCaseData.diagnosisStage}</div>
          </div>
        )}

        {/* 6. Treatment Plan */}
        {activeCaseData.treatmentPlan && (
          <div className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
            <h2 className="text-xl font-bold mb-4">Treatment Plan</h2>
            <div className="whitespace-pre-wrap text-lg leading-relaxed">{activeCaseData.treatmentPlan}</div>
          </div>
        )}

        {/* 7. Discussion Question */}
        {activeCaseData.question && (
          <div className={`p-6 rounded-xl border-l-4 border-l-primary shadow-sm ${cardClass}`}>
            <h2 className="text-xl font-bold mb-3 flex items-center gap-2">
              <span className="bg-primary text-white rounded-full w-6 h-6 flex items-center justify-center text-sm">?</span> 
              Discussion Question
            </h2>
            <div className="whitespace-pre-wrap text-lg font-medium leading-relaxed">{activeCaseData.question}</div>
          </div>
        )}

        {/* 8. DICOM and Links */}
        {(webLinks.length > 0 || dicomBundles.length > 0) && (
          <div className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
            <h2 className="text-xl font-bold mb-4 pb-2 border-b border-border/50">DICOM & Imaging Links</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {dicomBundles.map((bundle: any) => (
                <div key={bundle.id} className="flex items-center p-3 rounded-lg border border-border/50 hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                  <Folder className="h-10 w-10 text-blue-600 mr-4 flex-shrink-0 cursor-pointer" onClick={() => handleOpenOHIF(`/ohif-viewer/viewer?url=/api/dicom-manifest/${bundle.id}`)} />
                  <div className="flex-1 overflow-hidden cursor-pointer" onClick={() => handleOpenOHIF(`/ohif-viewer/viewer?url=/api/dicom-manifest/${bundle.id}`)}>
                    <p className="font-semibold truncate text-base">{bundle.fileName.replace("_manifest.json", "")}</p>
                    <p className={`text-sm ${textMutedClass}`}>DICOM Local Upload</p>
                  </div>
                  <Button size="sm" variant="secondary" className="ml-2" onClick={() => handleOpenOHIF(`/ohif-viewer/viewer?url=/api/dicom-manifest/${bundle.id}`)}>Open OHIF</Button>
                  <OpenInWeasisButton attachmentId={bundle.id} variant="cardAction" size="sm" className="ml-2" />
                </div>
              ))}
              {webLinks.map((link: any, index: number) => (
                <div key={index} className="flex items-center p-3 rounded-lg border border-border/50 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer" onClick={() => handleOpenOHIF(link.url)}>
                  <MonitorPlay className="h-10 w-10 text-indigo-600 mr-4 flex-shrink-0" />
                  <div className="flex-1 overflow-hidden">
                    <p className="font-semibold truncate text-base">{link.label || link.name}</p>
                    <p className={`text-sm ${textMutedClass}`}>Web URL</p>
                  </div>
                  <Button size="sm" variant="secondary" className="ml-2">Open Link</Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 9. Attachments (including linked Library content) */}
        {(nonBundleAttachments.length > 0 || libraryLinks.length > 0) && (
          <div className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
            <h2 className="text-xl font-bold mb-4 pb-2 border-b border-border/50">Attachments</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {nonBundleAttachments.map((attachment: any) => (
                <div
                  key={attachment.id}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    handleViewAttachment({
                      id: attachment.id,
                      fileName: attachment.fileName,
                      fileType: attachment.fileType,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleViewAttachment({
                        id: attachment.id,
                        fileName: attachment.fileName,
                        fileType: attachment.fileType,
                      });
                    }
                  }}
                  className="group relative flex flex-col p-2 rounded-lg border border-border/60 hover:border-primary/50 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="relative w-full">
                    <AttachmentThumbnail
                      attachmentId={attachment.id}
                      fileName={attachment.fileName}
                      fileType={attachment.fileType}
                      className="w-full aspect-[4/3]"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      onClick={(e) => handleDownloadAttachment(e, attachment)}
                      title="Download"
                      aria-label={`Download ${attachment.fileName}`}
                      className="absolute top-2 right-2 h-8 w-8 rounded-full shadow-md bg-background/90 hover:bg-background border border-border/60 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="w-full text-center mt-2 px-1">
                    <p className="text-xs font-medium truncate" title={attachment.fileName}>
                      {attachment.fileName}
                    </p>
                    <p className={`text-[11px] ${textMutedClass}`}>
                      {formatFileSize(attachment.fileSize)}
                    </p>
                  </div>
                </div>
              ))}

              {libraryLinks.map((link: any) => {
                const item = link.libraryItem;
                if (!item) return null;
                const viewerItem: ViewerAttachment = {
                  id: `lib-${item.id}`,
                  fileName: item.title || item.fileName,
                  fileType: item.fileType,
                  streamUrl: `/api/library/stream/${item.id}`,
                  downloadUrl: `/api/library/stream/${item.id}?download=1`,
                };
                return (
                  <div
                    key={`liblink-${link.id}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleViewAttachment(viewerItem)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleViewAttachment(viewerItem);
                      }
                    }}
                    className="group relative flex flex-col p-2 rounded-lg border border-border/60 hover:border-primary/50 hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="relative w-full">
                      <AttachmentThumbnail
                        streamUrl={`/api/library/stream/${item.id}`}
                        fileName={item.fileName}
                        fileType={item.fileType}
                        className="w-full aspect-[4/3]"
                      />
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-background/90 border border-border/60 px-2 py-0.5 text-[10px] font-medium shadow-sm">
                        <BookOpen className="h-3 w-3 text-primary" />
                        Library
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          window.open(`/api/library/stream/${item.id}?download=1`, "_blank");
                        }}
                        title="Download"
                        aria-label={`Download ${item.title || item.fileName}`}
                        className="absolute top-2 right-2 h-8 w-8 rounded-full shadow-md bg-background/90 hover:bg-background border border-border/60 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="w-full text-center mt-2 px-1">
                      <p className="text-xs font-medium truncate" title={item.title || item.fileName}>
                        {item.title || item.fileName}
                      </p>
                      <p className={`text-[11px] truncate ${textMutedClass}`}>
                        {item.section?.name ? `${item.section.name} · ` : ""}
                        {formatFileSize(item.fileSize)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 10. Specialists Opinions */}
        {activeCaseData.specialistsOpinions?.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-2xl font-bold mt-8 mb-4">Specialists&apos; Opinions</h2>
            {activeCaseData.specialistsOpinions.map((opinion: any) => (
              <div key={opinion.id} className={`p-6 rounded-xl border shadow-sm ${cardClass}`}>
                <div className="flex items-center justify-between mb-4 pb-2 border-b border-border/50">
                  <div>
                    <h3 className="font-bold text-lg">{opinion.consultant?.name}</h3>
                    <p className={`text-sm ${textMutedClass}`}>{opinion.department?.name}</p>
                  </div>
                  <p className={`text-sm ${textMutedClass}`}>{format(new Date(opinion.createdAt), "MMM d, yyyy h:mm a")}</p>
                </div>
                <div className="whitespace-pre-wrap text-lg leading-relaxed">{opinion.opinionText}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {viewingAttachment && (
        <FileViewerModal
          open={viewerModalOpen}
          onOpenChange={setViewerModalOpen}
          attachmentId={viewingAttachment.id}
          fileName={viewingAttachment.fileName}
          fileType={viewingAttachment.fileType}
          streamUrl={viewingAttachment.streamUrl}
          downloadUrl={viewingAttachment.downloadUrl}
          attachments={allViewableItems}
          onNavigate={(next: ViewerAttachment) => setViewingAttachment(next)}
        />
      )}
    </div>
  );

  if (!mounted) return null;
  return createPortal(presentationContent, document.body);
}
