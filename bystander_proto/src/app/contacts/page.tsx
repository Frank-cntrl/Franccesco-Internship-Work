"use client";

import { useState, useEffect, useCallback } from "react";
import { ContactList } from "../../components/ContactList";
import { AddContactModal } from "../../components/AddContactModal";
import { KeyShareDisplay } from "../../components/KeyShareDisplay";
import { Contact, fetchContacts, addContact, deleteContact } from "../../lib/contacts";
import { generateKey, exportKey } from "../../lib/crypto";
import { KeyStore } from "../../lib/storage";

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newContact, setNewContact] = useState<{ contact: Contact; key: string } | null>(null);

  const loadContacts = useCallback(async () => {
    const token = ""; // TODO: get from auth context
    const data = await fetchContacts(token);
    setContacts(data);
  }, []);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  const handleAdd = async (data: { name: string; phone?: string; email?: string }) => {
    const token = ""; // TODO: get from auth context

    const cryptoKey = await generateKey();
    const exportedKey = await exportKey(cryptoKey);

    const contact = await addContact(token, data);

    await KeyStore.saveContactKey(contact.id, exportedKey);

    setNewContact({ contact, key: exportedKey });
    await loadContacts();
  };

  const handleDelete = async (id: string) => {
    const token = ""; // TODO: get from auth context
    await deleteContact(token, id);
    await KeyStore.deleteContactKey(id);
    await loadContacts();
  };

  return (
    <main className="min-h-screen bg-gray-950 text-white p-6">
      <div className="max-w-sm mx-auto">
        <h1 className="text-2xl font-bold mb-6">Emergency Contacts</h1>

        <ContactList contacts={contacts} onDelete={handleDelete} />

        <button
          onClick={() => setShowAdd(true)}
          className="w-full mt-6 py-3 bg-blue-600 rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          Add Contact
        </button>

        <AddContactModal
          open={showAdd}
          onClose={() => setShowAdd(false)}
          onAdd={handleAdd}
        />

        {newContact && (
          <div className="mt-6">
            <KeyShareDisplay
              contactName={newContact.contact.name}
              encodedKey={newContact.key}
              inviteToken={newContact.contact.invite_token!}
            />
            <button
              onClick={() => setNewContact(null)}
              className="w-full mt-4 py-2 bg-gray-700 rounded text-sm"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
