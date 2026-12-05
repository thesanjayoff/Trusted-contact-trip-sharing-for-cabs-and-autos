import React, { useState } from "react";
import { Text } from "react-native";
import { APP_NAME } from "@payana/core";
import { Screen, Heading, Subtext, Button } from "../components/ui.js";
import { useT } from "../i18n/useT.js";
import { authenticate } from "../services/appLockService.js";

export function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const t = useT();
  const [failed, setFailed] = useState(false);

  async function tryUnlock() {
    const ok = await authenticate(t("settings.appLockPromptMessage"));
    if (ok) {
      onUnlocked();
    } else {
      setFailed(true);
    }
  }

  return (
    <Screen scroll={false}>
      <Heading>{APP_NAME}</Heading>
      <Subtext>{t("settings.appLockPromptMessage")}</Subtext>
      {failed && <Text style={{ color: "#f87171", marginBottom: 12 }}>{t("settings.appLockFailed")}</Text>}
      <Button label={t("settings.appLockUnlockButton")} onPress={tryUnlock} />
    </Screen>
  );
}
