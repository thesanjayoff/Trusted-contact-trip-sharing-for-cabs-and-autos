import { create } from "zustand";
import { randomToken } from "@payana/core";
import type { StoredContact } from "../types.js";
import { getContacts, saveContacts } from "../storage/appStorage.js";

interface ContactsStore {
  contacts: StoredContact[];
  loaded: boolean;
  load: () => Promise<void>;
  addContact: (displayName: string, phoneNumber: string) => Promise<void>;
  removeContact: (id: string) => Promise<void>;
}

export const useContactsStore = create<ContactsStore>((set, get) => ({
  contacts: [],
  loaded: false,
  load: async () => {
    const contacts = await getContacts();
    set({ contacts, loaded: true });
  },
  addContact: async (displayName, phoneNumber) => {
    const next = [...get().contacts, { id: randomToken(8), displayName, phoneNumber }];
    set({ contacts: next });
    await saveContacts(next);
  },
  removeContact: async (id) => {
    const next = get().contacts.filter((c) => c.id !== id);
    set({ contacts: next });
    await saveContacts(next);
  },
}));
