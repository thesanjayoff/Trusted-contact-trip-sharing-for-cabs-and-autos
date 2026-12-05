import React, { useEffect, useState } from "react";
import { Text, TextInput, View, StyleSheet } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types.js";
import { Screen, Heading, Subtext, Card, Button, colors } from "../components/ui.js";
import { useContactsStore } from "../state/contactsStore.js";
import { useT } from "../i18n/useT.js";

type Props = NativeStackScreenProps<RootStackParamList, "Contacts">;

export function ContactsScreen({}: Props) {
  const { contacts, load, loaded, addContact, removeContact } = useContactsStore();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const t = useT();

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  return (
    <Screen>
      <Heading>{t("contacts.title")}</Heading>
      <Subtext>{t("contacts.intro")}</Subtext>

      {contacts.length === 0 && <Subtext>{t("contacts.emptyState")}</Subtext>}

      {contacts.map((c) => (
        <Card key={c.id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={{ color: colors.text, fontWeight: "600" }}>{c.displayName}</Text>
            <Text style={{ color: colors.textMuted }}>{c.phoneNumber}</Text>
          </View>
          <Button label={t("contacts.removeButton")} variant="ghost" onPress={() => removeContact(c.id)} />
        </Card>
      ))}

      <Card>
        <Text style={{ color: colors.text, fontWeight: "600", marginBottom: 10 }}>{t("contacts.addHeading")}</Text>
        <TextInput
          placeholder={t("contacts.namePlaceholder")}
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
          style={styles.input}
        />
        <TextInput
          placeholder={t("contacts.phonePlaceholder")}
          placeholderTextColor={colors.textMuted}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          style={styles.input}
        />
        <Button
          label={t("contacts.addButton")}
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
