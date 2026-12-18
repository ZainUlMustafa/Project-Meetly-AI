import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ArrowUpRight, Check, CheckCircle2, CircleAlert, FileAudio2, LoaderCircle, Upload, X } from "lucide-react";
import type { UploadFileState } from "../types";

type Props = {
  open: boolean;
  files: UploadFileState[];
  uploading: boolean;
  onClose: () => void;
  onAddFiles: (files: FileList | File[]) => void;
  onClear: () => void;
  onRemove: (id: string) => void;
  onUpload: () => void;
};

function UploadStatus({ status }: { status: UploadFileState["status"] }) {
  if (status === "uploading") return <LoaderCircle size={16} className="spin status-icon status-uploading" />;
  if (status === "done") return <CheckCircle2 size={17} className="status-icon status-done" />;
  if (status === "error") return <CircleAlert size={17} className="status-icon status-error" />;
  return <span className="status-queued" />;
}

export default function UploadDialog({
  open,
  files,
  uploading,
  onClose,
  onAddFiles,
  onClear,
  onRemove,
  onUpload,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  if (!open) return null;

  function onFileInput(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) onAddFiles(event.target.files);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files) onAddFiles(event.dataTransfer.files);
  }

  const queuedCount = files.filter((file) => file.status === "queued" || file.status === "error").length;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !uploading) onClose();
      }}
    >
      <section className="upload-modal" role="dialog" aria-modal="true" aria-labelledby="upload-title">
        <div className="modal-header">
          <div><div className="modal-icon"><Upload size={19} /></div></div>
          <button className="icon-button" onClick={onClose} disabled={uploading} aria-label="Close upload"><X size={18} /></button>
        </div>
        <h2 id="upload-title">Upload transcripts</h2>
        <p className="modal-description">Choose one or more timestamped .txt transcript files to add to your workspace.</p>
        <div
          className={`drop-zone ${dragging ? "drop-zone-active" : ""}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") fileInputRef.current?.click();
          }}
        >
          <div className="drop-icon"><Upload size={19} /></div>
          <strong>Drop transcript files here, or <span>browse</span></strong>
          <small>UTF-8 .txt files · Multiple files supported</small>
          <input ref={fileInputRef} type="file" multiple accept=".txt,text/plain" onChange={onFileInput} hidden />
        </div>
        {files.length > 0 && (
          <div className="upload-queue">
            <div className="queue-heading">
              <span>Upload queue <b>{files.length}</b></span>
              <button onClick={onClear} disabled={uploading}>Clear all</button>
            </div>
            <div className="queue-list">
              {files.map((item) => (
                <div className="queue-file" key={item.id}>
                  <div className={`queue-file-icon queue-${item.status}`}><FileAudio2 size={16} /></div>
                  <div className="queue-file-copy">
                    <strong>{item.file.name}</strong>
                    <span>{item.message || `${(item.file.size / (1024 * 1024)).toFixed(1)} MB · ${item.status}`}</span>
                  </div>
                  <UploadStatus status={item.status} />
                  {!uploading && item.status !== "uploading" && (
                    <button className="queue-remove" onClick={() => onRemove(item.id)} aria-label={`Remove ${item.file.name}`}>
                      <X size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="modal-footer">
          <span className="secure-note"><Check size={14} /> Your files stay in your workspace</span>
          <button className="primary-button" disabled={!queuedCount || uploading} onClick={onUpload}>
            {uploading
              ? <><LoaderCircle size={16} className="spin" /> Uploading…</>
              : <>Upload {queuedCount || ""} files <ArrowUpRight size={15} /></>}
          </button>
        </div>
      </section>
    </div>
  );
}
