import NotesPanel from './NotesPanel';

// A client's notes and follow-ups — the shared notes panel pointed at a client.
export default function ClientNotesPanel({ client, canEdit, onChanged, bare = false }) {
  const name = `${client.firstName} ${client.lastName}`.trim();
  return <NotesPanel type="client" id={client.id} name={name} canEdit={canEdit} onChanged={onChanged} bare={bare} prefix="client" />;
}
