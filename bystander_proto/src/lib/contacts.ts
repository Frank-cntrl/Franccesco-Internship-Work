const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://bystander-o8pr.onrender.com";

export interface Contact {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  is_app_user: boolean;
  invite_accepted: boolean;
  invite_token?: string;
}

export async function fetchContacts(token: string): Promise<Contact[]> {
  const res = await fetch(`${API_URL}/contacts`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.json();
}

export async function addContact(
  token: string,
  data: { name: string; phone?: string; email?: string }
): Promise<Contact> {
  const res = await fetch(`${API_URL}/contacts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteContact(token: string, id: string): Promise<void> {
  await fetch(`${API_URL}/contacts/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}
