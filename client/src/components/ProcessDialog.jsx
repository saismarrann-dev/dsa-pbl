import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

export default function ProcessDialog({ onClose, onSave, busy, error, nextPid, original, rewind }) {
  const dialog = useRef(null);
  const [advanced, setAdvanced] = useState(Boolean(original?.blockAt));

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  async function submit(event) {
    event.preventDefault();
    const entries = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of Object.keys(entries)) {
      if (key !== 'name') entries[key] = Number(entries[key]);
    }
    if (await onSave(entries)) onClose();
  }

  return <dialog ref={dialog} aria-labelledby="process-dialog-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="dialog-heading">
      <div><h2 id="process-dialog-title">{original ? `Edit P${original.pid}` : 'Add process'}</h2><p>Set the workload inputs for this process.</p></div>
      <button type="button" className="icon-button" disabled={busy} aria-label="Close" onClick={onClose}><Icon name="close" /></button>
    </div>
    <form onSubmit={submit}>
      <div className="form-grid">
        <label>Process name<input name="name" required maxLength="64" placeholder="e.g. Indexer" defaultValue={original?.name} autoFocus /></label>
        <label>PID<input name="pid" type="number" min="1" max="999999" defaultValue={original?.pid ?? nextPid} required /></label>
        <label>Arrival time<input name="arrival" type="number" min="0" max="4096" defaultValue={original?.arrival ?? 0} required /></label>
        <label>CPU burst<input name="burst" type="number" min="1" max="256" defaultValue={original?.burst ?? 6} required /></label>
        <label>Weight<input name="weight" type="number" min="1" max="10000" defaultValue={original?.weight ?? 1024} required /><small>CFS share</small></label>
        <label>Priority<input name="priority" type="number" min="-20" max="19" defaultValue={original?.priority ?? 0} required /><small>Lower numbers dispatch first in Priority</small></label>
      </div>
      <button type="button" className="button subtle advanced" aria-expanded={advanced} aria-controls="process-io"
        onClick={() => setAdvanced(value => !value)}><Icon name="settings" /> Optional I/O block</button>
      <div className="form-grid" id="process-io" hidden={!advanced}>
        <label>Block after CPU units<input name="blockAt" type="number" min="0" max="255" defaultValue={original?.blockAt ?? 0} /></label>
        <label>I/O duration<input name="ioTime" type="number" min="0" max="4096" defaultValue={original?.ioTime ?? 0} /></label>
      </div>
      {rewind && <p className="rewind-note">Saving restarts this run at time zero and clears its timeline. All configured processes are kept.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <footer><button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button primary" disabled={busy} type="submit">{rewind ? 'Save & rewind' : original ? 'Save changes' : 'Add process'}</button></footer>
    </form>
  </dialog>;
}
