"use client";

import { useId, useState } from "react";
import { FILE_TYPE_SINGULAR } from "@/lib/client/files";
import type {
  PublicCctv,
  PublicChat,
  PublicEmail,
  PublicFile,
  PublicLog,
  PublicMemo,
  PublicVoicemail,
  Rich,
} from "@/lib/engine/types";
import { CctvFrame } from "./CctvFrame";
import { RichText } from "./RichText";
import fx from "./evidence-effects.module.css";
import styles from "./FileViewer.module.css";

/**
 * Shows one record: a short header, then the body laid out for its type. The internal
 * file code sits last in the fact list. It is not shown anywhere in the archive list.
 * It has no outer margin. The screen that places it sets the space around it.
 */
export function FileViewer({ file }: { file: PublicFile }) {
  const titleId = useId();
  return (
    <article className={styles.viewer} aria-labelledby={titleId}>
      <header className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          {file.title}
        </h2>
        <dl className={styles.meta}>
          <div>
            <dt>Type:</dt> <dd>{FILE_TYPE_SINGULAR[file.type]}</dd>
          </div>
          <div>
            <dt>Time:</dt> <dd>{file.timestamp}</dd>
          </div>
          <div>
            <dt>File code:</dt> <dd>{file.id}</dd>
          </div>
        </dl>
        {file.watermark ? (
          <p className={`${styles.watermark} ${fx.watermark}`}>
            <span className="visually-hidden">Marked: </span>
            {file.watermark}
          </p>
        ) : null}
      </header>
      <FileBody file={file} />
    </article>
  );
}

function FileBody({ file }: { file: PublicFile }) {
  switch (file.type) {
    case "email":
      return <EmailBody file={file} />;
    case "chat":
      return <ChatBody file={file} />;
    case "cctv":
      // Keyed by the photo, so a still that failed to load does not leave its placeholder on the next one.
      return <CctvBody key={file.image} file={file} />;
    case "voicemail":
      return <VoicemailBody file={file} />;
    case "log":
      return <LogBody file={file} />;
    case "memo":
      return <MemoBody file={file} />;
  }
}

/** Every markup-enabled field goes through RichText with the file it belongs to. */
function Field({ file, value }: { file: PublicFile; value: Rich }) {
  return <RichText value={value} fileId={file.id} fileTitle={file.title} />;
}

function EmailBody({ file }: { file: PublicEmail }) {
  return (
    <div className={styles.measure}>
      <dl className="facts">
        <dt>From</dt>
        <dd>
          <Field file={file} value={file.from} />
        </dd>
        <dt>To</dt>
        <dd>
          <Field file={file} value={file.to} />
        </dd>
        <dt>Subject</dt>
        <dd>
          <Field file={file} value={file.subject} />
        </dd>
      </dl>
      <div>
        <Field file={file} value={file.body} />
      </div>
    </div>
  );
}

function ChatBody({ file }: { file: PublicChat }) {
  return (
    <div className={styles.measure}>
      <dl className="facts">
        <dt>Channel</dt>
        <dd>{file.channel}</dd>
      </dl>
      <ol className={styles.messages}>
        {file.messages.map((message, index) => (
          <li key={index} className={styles.message}>
            <p className={styles.messageHead}>
              <strong>{message.author}</strong> <span className={styles.messageTime}>{message.time}</span>
            </p>
            <p className={styles.messageText}>
              <Field file={file} value={message.text} />
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function CctvBody({ file }: { file: PublicCctv }) {
  // The frame draws the camera look on the photo, lets it be enlarged, and prints the camera and
  // time under it. Until the photo is in public/evidence it shows a labeled placeholder instead.
  return (
    <figure className={`${styles.measure} ${styles.figure}`}>
      <CctvFrame src={file.image} alt={`Still from ${file.camera}`} camera={file.camera} timestamp={file.timestamp} />
      <figcaption className={styles.figcaption}>
        <p className={styles.caption}>
          <Field file={file} value={file.caption} />
        </p>
      </figcaption>
    </figure>
  );
}

function VoicemailBody({ file }: { file: PublicVoicemail }) {
  return (
    <div className={styles.measure}>
      <dl className="facts">
        <dt>From</dt>
        <dd>
          <Field file={file} value={file.from} />
        </dd>
        <dt>To</dt>
        <dd>
          <Field file={file} value={file.to} />
        </dd>
        <dt>Length</dt>
        <dd>{file.duration}</dd>
      </dl>
      {file.audio ? <VoicemailAudio key={file.audio} src={file.audio} /> : null}
      <h3>Transcript</h3>
      <div>
        <Field file={file} value={file.transcript} />
      </div>
    </div>
  );
}

function VoicemailAudio({ src }: { src: string }) {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return <p className={styles.audioMissing}>Audio not delivered yet. The transcript below stands in for it.</p>;
  }
  return (
    <audio
      className={styles.audio}
      controls
      preload="metadata"
      src={src}
      aria-label="Voicemail audio"
      onError={() => setMissing(true)}
    />
  );
}

function LogBody({ file }: { file: PublicLog }) {
  // In a narrow space the stylesheet stacks each row into a short fact list. The roles keep it a table for screen readers.
  return (
    <div className={`table-wrap ${styles.logWrap}`}>
      <table className={`table ${styles.log}`} role="table" aria-label={file.title}>
        <thead role="rowgroup">
          <tr role="row">
            {file.columns.map((column, index) => (
              <th key={index} role="columnheader" scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {file.rows.map((row, rowIndex) => (
            <tr key={rowIndex} role="row">
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} role="cell" data-label={file.columns[cellIndex]}>
                  <Field file={file} value={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MemoBody({ file }: { file: PublicMemo }) {
  return (
    <div className={styles.measure}>
      <Field file={file} value={file.body} />
    </div>
  );
}
