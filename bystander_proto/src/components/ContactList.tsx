import { Contact } from "../lib/contacts";

interface ContactListProps {
  contacts: Contact[];
  onDelete: (id: string) => void;
}

export function ContactList({ contacts, onDelete }: ContactListProps) {
  if (contacts.length === 0) {
    return (
      <div className="text-center text-gray-500 py-8">
        No emergency contacts yet. Add someone you trust.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {contacts.map((contact) => (
        <div
          key={contact.id}
          className="flex items-center justify-between p-4 bg-gray-800 rounded-lg"
        >
          <div>
            <div className="font-medium">{contact.name}</div>
            <div className="text-sm text-gray-400">
              {contact.phone || contact.email}
            </div>
            <div className="text-xs mt-1">
              {contact.is_app_user ? (
                <span className="text-green-400">App user</span>
              ) : (
                <span className="text-yellow-400">External</span>
              )}
              {contact.invite_accepted && (
                <span className="text-green-400 ml-2">Paired</span>
              )}
            </div>
          </div>
          <button
            onClick={() => onDelete(contact.id)}
            className="text-red-400 hover:text-red-300 text-sm"
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
