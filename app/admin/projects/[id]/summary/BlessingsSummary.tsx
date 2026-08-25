"use client";

// Numbered overview of every collected submission: photo, blessing, each
// answered question with its answer, and the status pill. Status
// styling/labels mirror InviteesTable.tsx's STATUS_STYLE/statusOf exactly
// (kept as its own small copy here rather than importing that "use client"
// table component). The status pill is clickable — same manual-override
// mechanism as InviteesTable's "שינוי סטטוס" — and a chip row above the list
// filters the whole page down to one status at a time.

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  updateInviteeManualStatus,
  addInviteeMediaAsset,
  deleteMediaAsset,
  updateSubmissionAdditionalText,
} from "../../../../../lib/actions";

type Question = { id: string; textHe: string; textRu: string | null; textEn: string | null };

type Submission = {
  inviteeId: string;
  name: string;
  language: string | null;
  manualStatus: string | null;
  completedAt: Date | null;
  submittedAt: Date;
  blessingText: string | null;
  blessingSignedBy: string | null;
  additionalText: string | null;
  photoId: string | null;
  photoUrl: string | null;
  answers: { questionId: string; text: string }[];
};

type Props = {
  projectId: string;
  defaultLanguage: string;
  questions: Question[];
  submissions: Submission[];
};

const STATUS_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  designDone: { bg: "#e6f4ea", color: "#1e7d3c", label: "הסתיים עיצוב" },
  inDesign: { bg: "#fde8f6", color: "#a3197b", label: "בעיצוב" },
  // Manual-only, like the rest — marks a submission the admin decided not to
  // include in the album design (e.g. duplicate, off-topic, low quality),
  // so it stops showing up under "בעיצוב"/"הסתיים עיצוב" without deleting
  // the actual submission data.
  notForDesign: { bg: "#fdecea", color: "#c62828", label: "לא לעיצוב" },
  submitted: { bg: "#e3f8ec", color: "#0f9d58", label: "הוגש" },
  inProgress: { bg: "#f1effb", color: "#5838b8", label: "בתהליך" },
  // Kept in the style map (so a legacy manualStatus value still resolves to
  // real colors/label) but left out of CHIP_STATUSES/MANUAL_STATUS_OPTIONS
  // below — every invitee on this page already has a submission, so
  // "נפתח"/"נשלח"/"טרם נשלח" never actually occur here.
  viewed: { bg: "#e8f0fe", color: "#1a56db", label: "נפתח" },
  sent: { bg: "#fef6e0", color: "#a15c00", label: "נשלח" },
  pending: { bg: "#f1f1f1", color: "#777", label: "טרם נשלח" },
};

// The statuses that actually apply to a submission — drives both the filter
// chip row and the status pill's own dropdown. Excludes viewed/sent/pending
// (pre-submission states that can't occur on this page).
const RELEVANT_STATUSES: (keyof typeof STATUS_STYLE)[] = [
  "inProgress",
  "submitted",
  "inDesign",
  "designDone",
  "notForDesign",
];

// Options offered from the status pill's own dropdown — RELEVANT_STATUSES
// plus "אוטומטי" (clears manualStatus, handing control back to statusOf's
// own completedAt-based computation).
const MANUAL_STATUS_OPTIONS: { value: string | null; label: string }[] = [
  { value: null, label: "אוטומטי (לפי הפעילות בפועל)" },
  ...RELEVANT_STATUSES.map((key) => ({ value: key, label: STATUS_STYLE[key].label })),
];

function isKnownStatus(value: string): value is keyof typeof STATUS_STYLE {
  return value in STATUS_STYLE;
}

function statusOf(s: Submission): keyof typeof STATUS_STYLE {
  if (s.manualStatus && isKnownStatus(s.manualStatus)) return s.manualStatus;
  if (s.completedAt) return "submitted";
  return "inProgress";
}

// Cloudinary URLs end in a real file extension — reused as the downloaded
// file's extension, same helper as AlbumPageView.tsx's own.
function extensionFromUrl(url: string): string {
  const match = /\.([a-zA-Z0-9]+)(?:\?|$)/.exec(url);
  return match ? `.${match[1]}` : ".jpg";
}

function questionText(q: Question, lang: string | null): string {
  if (lang === "RU" && q.textRu) return q.textRu;
  if (lang === "EN" && q.textEn) return q.textEn;
  return q.textHe;
}

// The "בורר מצבים" chip row above the list — filters the whole page down to
// one status (or "הכל"), each chip carrying a live count.
function StatusChip({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        border: active ? "1px solid #1e1f25" : "1px solid #ddd",
        background: active ? "#1e1f25" : "white",
        color: active ? "white" : "#444",
        borderRadius: 999,
        padding: "6px 12px",
        fontSize: 13,
        fontWeight: 600,
        cursor: "pointer",
      }}
    >
      {label}
      <span
        style={{
          fontSize: 11,
          fontWeight: 700,
          background: active ? "rgba(255,255,255,0.2)" : "#f1f1f1",
          color: active ? "white" : "#888",
          borderRadius: 999,
          padding: "1px 7px",
        }}
      >
        {count}
      </span>
    </button>
  );
}

// The status pill, made clickable — opens a dropdown of every manual-status
// option (same set as InviteesTable's "שינוי סטטוס" menu) and writes
// straight onto Invitee.manualStatus via the shared server action.
function StatusPicker({
  inviteeId,
  projectId,
  status,
}: {
  inviteeId: string;
  projectId: string;
  status: keyof typeof STATUS_STYLE;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const style = STATUS_STYLE[status];

  async function handleSelect(value: string | null) {
    setOpen(false);
    setSaving(true);
    try {
      await updateInviteeManualStatus(inviteeId, projectId, value);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ position: "relative", flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={saving}
        title="לחיצה תפתח אפשרויות לשינוי הסטטוס"
        style={{
          ...pillStyle,
          background: style.bg,
          color: style.color,
          border: "none",
          cursor: saving ? "wait" : "pointer",
          opacity: saving ? 0.6 : 1,
        }}
      >
        {style.label} ▾
      </button>
      {open && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 9 }} onClick={() => setOpen(false)} />
          <div
            style={{
              position: "absolute",
              top: "calc(100% + 4px)",
              insetInlineEnd: 0,
              background: "white",
              border: "1px solid #e6e4e0",
              borderRadius: 10,
              boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
              minWidth: 200,
              padding: 4,
              zIndex: 10,
            }}
          >
            {MANUAL_STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value ?? "auto"}
                type="button"
                onClick={() => handleSelect(opt.value)}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "start",
                  background: "none",
                  border: "none",
                  padding: "8px 10px",
                  borderRadius: 6,
                  fontSize: 13,
                  cursor: "pointer",
                  color: "#2b2b2b",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "#f5f4f2")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// Small inline copy-to-clipboard button placed next to a text label — same
// idea as SubmissionBook.tsx's CopyButton, kept as its own tiny copy here
// since that component isn't exported for reuse.
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard permission denied or unavailable — silently ignore, same
      // as SubmissionBook's CopyButton.
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="העתקה"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        background: "none",
        border: "none",
        padding: "2px 4px",
        borderRadius: 6,
        cursor: "pointer",
        color: copied ? "#0f9d58" : "#999",
        fontSize: 11,
        fontWeight: 600,
      }}
    >
      <CopyIcon />
      {copied ? "הועתק" : "העתקה"}
    </button>
  );
}

// Small round download button overlaid on the photo's corner — same
// fetch-as-blob approach as AlbumPageView.tsx's handleDownload, so it
// downloads instead of just navigating to the raw Cloudinary URL.
function DownloadPhotoButton({ url, inviteeId }: { url: string; inviteeId: string }) {
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    setDownloading(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = `${inviteeId}${extensionFromUrl(url)}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      title="הורדת תמונה"
      style={{
        position: "absolute",
        bottom: 6,
        insetInlineEnd: 6,
        width: 26,
        height: 26,
        borderRadius: "50%",
        border: "none",
        background: "rgba(0,0,0,0.55)",
        color: "white",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: downloading ? "wait" : "pointer",
        opacity: downloading ? 0.6 : 1,
      }}
    >
      <DownloadIcon />
    </button>
  );
}

// Uploads (or replaces) this invitee's photo — for guests who sent it
// through another channel (WhatsApp etc.) instead of the submission form.
// Same sign → Cloudinary upload → addInviteeMediaAsset flow as
// AlbumPageView.tsx's own handleUpload, including deleting whatever photo
// was there first (the guest-facing book only ever shows mediaAssets[0], so
// uploading here must replace, never accumulate, a second hidden row).
function UploadPhotoButton({
  inviteeId,
  projectId,
  photoId,
  variant,
}: {
  inviteeId: string;
  projectId: string;
  photoId: string | null;
  variant: "add" | "replace";
}) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    setUploading(true);
    try {
      const signRes = await fetch("/api/admin/invitee-photo-sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteeId, projectId }),
      });
      if (!signRes.ok) throw new Error();
      const sign = await signRes.json();

      const uploadData = new FormData();
      uploadData.append("file", file);
      uploadData.append("api_key", sign.apiKey);
      uploadData.append("timestamp", String(sign.timestamp));
      uploadData.append("signature", sign.signature);
      uploadData.append("folder", sign.folder);
      uploadData.append("public_id", sign.publicId);
      uploadData.append("tags", sign.tag);

      const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${sign.cloudName}/image/upload`, {
        method: "POST",
        body: uploadData,
      });
      if (!uploadRes.ok) throw new Error();
      const uploaded = await uploadRes.json();

      if (photoId) {
        await deleteMediaAsset(photoId, projectId);
      }
      await addInviteeMediaAsset(inviteeId, projectId, {
        cloudinaryPublicId: uploaded.public_id,
        url: uploaded.secure_url,
        width: uploaded.width,
        height: uploaded.height,
        format: uploaded.format,
      });
      router.refresh();
    } catch {
      window.alert("העלאת התמונה נכשלה, נסי שוב");
    } finally {
      setUploading(false);
    }
  }

  const trigger = (
    <button
      type="button"
      onClick={() => fileInputRef.current?.click()}
      disabled={uploading}
      title={variant === "add" ? "העלאת תמונה" : "החלפת תמונה"}
      style={
        variant === "add"
          ? {
              display: "flex",
              alignItems: "center",
              gap: 4,
              margin: "6px auto 0",
              border: "1px solid #ddd",
              background: "white",
              color: "#555",
              borderRadius: 999,
              padding: "4px 10px",
              fontSize: 11,
              fontWeight: 600,
              cursor: uploading ? "wait" : "pointer",
              opacity: uploading ? 0.6 : 1,
            }
          : {
              position: "absolute",
              bottom: 6,
              insetInlineStart: 6,
              width: 26,
              height: 26,
              borderRadius: "50%",
              border: "none",
              background: "rgba(0,0,0,0.55)",
              color: "white",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: uploading ? "wait" : "pointer",
              opacity: uploading ? 0.6 : 1,
            }
      }
    >
      <UploadIcon />
      {variant === "add" && "העלאת תמונה"}
    </button>
  );

  return (
    <>
      {trigger}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) handleFile(file);
        }}
      />
    </>
  );
}

// The "+" next to the copy buttons — lets the admin attach text that arrived
// through another channel (WhatsApp etc.), stored on Submission.additionalText
// (an existing field meant exactly for this — see its schema comment).
function AdditionalTextBlock({ inviteeId, projectId, text }: { inviteeId: string; projectId: string; text: string | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await updateSubmissionAdditionalText(inviteeId, projectId, draft);
      router.refresh();
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div>
        <div style={{ ...labelStyle, marginBottom: 4 }}>טקסט נוסף (ממקור אחר)</div>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          autoFocus
          style={{
            width: "100%",
            boxSizing: "border-box",
            border: "1px solid #ddd",
            borderRadius: 8,
            padding: 8,
            fontSize: 14,
            fontFamily: "inherit",
            resize: "vertical",
          }}
        />
        <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{
              border: "none",
              background: "#1e1f25",
              color: "white",
              borderRadius: 999,
              padding: "5px 14px",
              fontSize: 12,
              fontWeight: 600,
              cursor: saving ? "wait" : "pointer",
            }}
          >
            שמירה
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(text ?? "");
              setEditing(false);
            }}
            disabled={saving}
            style={{
              border: "1px solid #ddd",
              background: "white",
              color: "#555",
              borderRadius: 999,
              padding: "5px 14px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            ביטול
          </button>
        </div>
      </div>
    );
  }

  if (text) {
    return (
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
          <div style={{ ...labelStyle, marginBottom: 0 }}>טקסט נוסף</div>
          <CopyButton text={text} />
          <button
            type="button"
            onClick={() => setEditing(true)}
            title="עריכת הטקסט הנוסף"
            style={{ background: "none", border: "none", padding: 2, cursor: "pointer", color: "#999" }}
          >
            <PlusIcon />
          </button>
        </div>
        <div style={textStyle}>{text}</div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        alignSelf: "flex-start",
        background: "none",
        border: "1px dashed #ccc",
        borderRadius: 999,
        padding: "4px 10px",
        fontSize: 12,
        fontWeight: 600,
        color: "#777",
        cursor: "pointer",
      }}
    >
      <PlusIcon />
      הוספת טקסט ממקור אחר
    </button>
  );
}

function UploadIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none">
      <path d="M10 13V3m0 0 3.5 3.5M10 3 6.5 6.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15.5v.5A1.5 1.5 0 0 0 5.5 17.5h9a1.5 1.5 0 0 0 1.5-1.5v-.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 20 20" fill="none">
      <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none">
      <path d="M10 3v10m0 0 3.5-3.5M10 13l-3.5-3.5" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15.5v.5A1.5 1.5 0 0 0 5.5 17.5h9a1.5 1.5 0 0 0 1.5-1.5v-.5" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 20 20" fill="none">
      <rect x="7" y="7" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M4.5 13H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 2h8A1.5 1.5 0 0 1 13.5 3.5V4" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export default function BlessingsSummary({ projectId, defaultLanguage, questions, submissions }: Props) {
  // Numbering reflects submission order regardless of the active filter —
  // computed once, before the status chips narrow what's actually shown.
  const numbered = useMemo(() => submissions.map((s, i) => ({ ...s, position: i + 1 })), [submissions]);

  const [statusFilter, setStatusFilter] = useState<keyof typeof STATUS_STYLE | "all">("all");

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const key of Object.keys(STATUS_STYLE)) c[key] = 0;
    for (const s of numbered) c[statusOf(s)] += 1;
    return c;
  }, [numbered]);

  const visible = statusFilter === "all" ? numbered : numbered.filter((s) => statusOf(s) === statusFilter);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, minHeight: 0 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <StatusChip label="הכל" count={numbered.length} active={statusFilter === "all"} onClick={() => setStatusFilter("all")} />
        {RELEVANT_STATUSES.map((key) => (
          <StatusChip
            key={key}
            label={STATUS_STYLE[key].label}
            count={counts[key]}
            active={statusFilter === key}
            onClick={() => setStatusFilter(key)}
          />
        ))}
      </div>

      {visible.length === 0 ? (
        <div style={{ ...cardStyle, textAlign: "center", color: "#888", padding: 40 }}>
          אין ברכות בסטטוס הזה.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, overflowY: "auto", paddingBottom: 8 }}>
          {visible.map((s) => {
            const lang = s.language ?? defaultLanguage;
            const answeredQuestions = questions
              .map((q) => ({ q, answer: s.answers.find((a) => a.questionId === q.id) }))
              .filter((x): x is { q: Question; answer: { questionId: string; text: string } } => Boolean(x.answer?.text?.trim()));

            return (
              <div key={s.inviteeId} style={cardStyle}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      background: "#1e1f25",
                      color: "white",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 13,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {s.position}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, flex: 1, minWidth: 0 }}>{s.name}</div>
                  <StatusPicker inviteeId={s.inviteeId} projectId={projectId} status={statusOf(s)} />
                </div>

                <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                  <div style={{ width: 140, flexShrink: 0, position: "relative" }}>
                    {s.photoUrl ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={s.photoUrl}
                          alt={s.name}
                          style={{ width: "100%", height: 140, objectFit: "cover", borderRadius: 12, border: "1px solid #eee" }}
                        />
                        <DownloadPhotoButton url={s.photoUrl} inviteeId={s.inviteeId} />
                        <UploadPhotoButton inviteeId={s.inviteeId} projectId={projectId} photoId={s.photoId} variant="replace" />
                      </>
                    ) : (
                      <div
                        style={{
                          width: "100%",
                          height: 140,
                          borderRadius: 12,
                          border: "1px dashed #ddd",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#aaa",
                          fontSize: 12,
                          textAlign: "center",
                          padding: 8,
                          boxSizing: "border-box",
                        }}
                      >
                        אין תמונה
                        <UploadPhotoButton inviteeId={s.inviteeId} projectId={projectId} photoId={null} variant="add" />
                      </div>
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 220, display: "flex", flexDirection: "column", gap: 12 }}>
                    {s.blessingText && (
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                          <div style={{ ...labelStyle, marginBottom: 0 }}>ברכה</div>
                          <CopyButton text={s.blessingText} />
                        </div>
                        <div style={textStyle}>{s.blessingText}</div>
                        {s.blessingSignedBy && <div style={signedByStyle}>מאת: {s.blessingSignedBy}</div>}
                      </div>
                    )}

                    {answeredQuestions.map(({ q, answer }) => (
                      <div key={q.id}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                          <div style={{ ...labelStyle, marginBottom: 0 }}>{questionText(q, lang)}</div>
                          <CopyButton text={answer.text} />
                        </div>
                        <div style={textStyle}>{answer.text}</div>
                      </div>
                    ))}

                    {!s.blessingText && answeredQuestions.length === 0 && !s.additionalText && (
                      <div style={{ color: "#aaa", fontSize: 13 }}>אין עדיין טקסט.</div>
                    )}

                    <AdditionalTextBlock inviteeId={s.inviteeId} projectId={projectId} text={s.additionalText} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  background: "white",
  border: "1px solid #eee",
  borderRadius: 16,
  padding: 20,
  boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
};

const pillStyle: React.CSSProperties = {
  display: "inline-block",
  padding: "3px 10px",
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 500,
  flexShrink: 0,
};

const labelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: "#999",
  marginBottom: 4,
};

const textStyle: React.CSSProperties = {
  fontSize: 14,
  color: "#2b2b2b",
  whiteSpace: "pre-wrap",
  overflowWrap: "break-word",
  wordBreak: "break-word",
};

const signedByStyle: React.CSSProperties = {
  fontSize: 12,
  color: "#888",
  marginTop: 4,
  fontStyle: "italic",
};
