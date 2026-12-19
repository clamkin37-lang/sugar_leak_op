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
import { RichText } from "./RichText";
import styles from "./FileViewer.module.css";

/**
 * Shows one evidence file: a short header, then the body laid out for its type.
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
            <dt>File ID:</dt> <dd>{file.id}</dd>
          </div>
        </dl>
        {file.watermark ? (
          <p className={styles.watermark}>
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

/** Photo paths that already failed in this page view, so reopening a file does not flash a broken image. */
const missingPhotos = new Set<string>();

function CctvBody({ file }: { file: PublicCctv }) {
  const [missing, setMissing] = useState(() => missingPhotos.has(file.image));
  return (
    <figure className={`${styles.measure} ${styles.figure}`}>
      {missing ? (
        <div className={styles.placeholder}>
          <p className={styles.placeholderTitle}>Photo not delivered yet</p>
          <p className={styles.placeholderCamera}>{file.camera}</p>
        </div>
      ) : (
        // A plain img on purpose. The photo may not be in public/evidence yet, and a
        // failed load has to swap straight to the labeled placeholder.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.photo}
          src={file.image}
          alt={`Still from ${file.camera}`}
          width={1280}
          height={720}
          onError={() => {
            missingPhotos.add(file.image);
            setMissing(true);
          }}
        />
      )}
      <figcaption className={styles.figcaption}>
        <dl className="facts">
          <dt>Camera</dt>
          <dd>{file.camera}</dd>
          <dt>Time</dt>
          <dd>{file.timestamp}</dd>
        </dl>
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
