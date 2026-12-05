import React, { useEffect, useState } from "react";
import { Text, TextInput, View, StyleSheet } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, colors } from "../components/ui.js";
import { useContactsStore } from "../state/contactsStore.js";

type Props = NativeStackScreenProps<RootStackParamList, "Contacts">;

export function ContactsScreen({}: Props) {
  const { contacts, load, loaded, addContact, removeContact } = useContactsStore();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  return (
    <Screen>
      <Heading>Trusted contacts</Heading>
      <Subtext>
        Only people you add here can ever be invited to a trip share. Phone numbers stay on your device — they're
        never uploaded to the relay.
      </Subtext>

      {contacts.map((c) => (
        <Card key={c.id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={{ color: colors.text, fontWeight: "600" }}>{c.displayName}</Text>
            <Text style={{ color: colors.textMuted }}>{c.phoneNumber}</Text>
          </View>
          <Button label="Remove" variant="ghost" onPress={() => removeContact(c.id)} />
        </Card>
      ))}

      <Card>
        <Text style={{ color: colors.text, fontWeight: "600", marginBottom: 10 }}>Add a contact</Text>
        <TextInput
          placeholder="Name"
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
          style={styles.input}
        />
        <TextInput
          placeholder="Phone number"
          placeholderTextColor={colors.textMuted}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          style={styles.input}
        />
        <Button
          label="Add contact"
          disabled={!name.trim() || !phone.trim()}
          onPress={async () => {
            await addContact(name.trim(), phone.trim());
            setName("");
            setPhone("");
          }}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
