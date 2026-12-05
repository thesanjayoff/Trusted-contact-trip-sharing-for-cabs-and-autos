import "leaflet/dist/leaflet.css";
import "./style.css";
import {
  parseShareLink,
  keyBytesFromLink,
  decryptLocationUpdate,
  decodeTripUpdate,
  t,
  APP_NAME,
  OFFICIAL_EMERGENCY_NUMBER,
  VEHICLE_ICONS,
  type Locale,
  type TripUpdatePayload,
} from "@payana/core";
import { getTripStatus, getLocationsSince, acceptRecipient, leaveRecipient, ackRecipient } from "./api.js";
import { MapView } from "./mapView.js";

const root = document.getElementById("app")!;
const POLL_INTERVAL_MS = 6000;

let locale: Locale = (localStorage.getItem("ptv_locale") as Locale | null) ?? "en";
function tt(key: string, vars?: Record<string, string | number>) {
  return t(locale, key, vars);
}

function langSwitchHtml(): string {
  return `
    <div class="lang-switch" role="group" aria-label="Language">
      <button type="button" data-lang="en" aria-pressed="${locale === "en"}">EN</button>
      <button type="button" data-lang="ta" aria-pressed="${locale === "ta"}">தமிழ்</button>
    </div>`;
}

function wireLangSwitch(onChange: () => void) {
  root.querySelectorAll<HTMLButtonElement>("[data-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      locale = btn.dataset.lang as Locale;
      localStorage.setItem("ptv_locale", locale);
      onChange();
    });
  });
}

function renderInvalidLink() {
  root.innerHTML = `
    <div class="screen">
      <h1>${APP_NAME}</h1>
      <p>This link isn't valid or is incomplete. Ask the traveller to resend it from the app.</p>
    </div>`;
}

const parts = parseShareLink(window.location.href);
if (!parts) {
  renderInvalidLink();
} else {
  void main(parts);
}

async function main(parts: NonNullable<ReturnType<typeof parseShareLink>>) {
  const { key } = keyBytesFromLink(parts);
  const acceptedStorageKey = `ptv_accepted_${parts.shareToken}_${parts.recipientToken}`;
  const muteStorageKey = `ptv_mute_${parts.shareToken}_${parts.recipientToken}`;

  let mapView: MapView | null = null;
  let lastSeenCounter = -1;
  let latestPayload: TripUpdatePayload | null = null;
  let relayStatus: "active" | "ended" | "revoked" | "expired" | null = null;
  let expiresAt = 0;
  let pollHandle: ReturnType<typeof setInterval> | null = null;
  let muted = localStorage.getItem(muteStorageKey) === "1";
  let leftShare = false;

  function renderConsent() {
    root.innerHTML = `
      <div class="screen">
        <div>${langSwitchHtml()}</div>
        <h1>${APP_NAME}</h1>
        <div class="card">
          <p>Someone has shared a live trip with you using ${APP_NAME}, a trusted-contact
          safety app. If you accept, you'll be able to see their live location, trip
          details, and get alerted if something seems wrong — only for this one trip,
          only until it ends or they stop sharing.</p>
          <p class="muted">You can leave at any time. The person sharing can always see
          whether you've accepted, and can stop sharing with you specifically or with
          everyone at once.</p>
        </div>
        <div class="action-row">
          <button class="btn btn-primary" id="accept-btn" type="button">Accept and view trip</button>
        </div>
      </div>`;
    wireLangSwitch(renderConsent);
    root.querySelector("#accept-btn")?.addEventListener("click", () => {
      acceptRecipient(parts.shareToken, parts.recipientToken).catch(() => {});
      localStorage.setItem(acceptedStorageKey, "1");
      startViewing();
    });
  }

  function renderEnded(reason: "ended" | "revoked" | "expired" | "left") {
    stopPolling();
    if (mapView) {
      mapView.destroy();
      mapView = null;
    }
    const messages: Record<typeof reason, string> = {
      ended: tt("viewer.stateEnded"),
      revoked: tt("viewer.stateEnded"),
      expired: tt("viewer.stateEnded"),
      left: "You've left this share.",
    };
    root.innerHTML = `
      <div class="screen">
        <div>${langSwitchHtml()}</div>
        <h1>${APP_NAME}</h1>
        <div class="card">
          <p><strong>${messages[reason]}</strong></p>
          <p class="muted">${tt("viewer.noHistory")}</p>
        </div>
      </div>`;
    wireLangSwitch(() => renderEnded(reason));
  }

  function stopPolling() {
    if (pollHandle) clearInterval(pollHandle);
    pollHandle = null;
  }

  function statusBadge(payload: TripUpdatePayload | null): { cls: string; label: string } {
    if (!payload) return { cls: "badge-active", label: tt("common.loading") };
    switch (payload.status) {
      case "arrived_safely":
        return { cls: "badge-arrived", label: tt("viewer.stateArrived") };
      case "check_in_overdue":
        return { cls: "badge-overdue", label: tt("viewer.stateOverdue") };
      case "awaiting_are_you_ok":
      case "alert_contacts_notified":
        return { cls: "badge-alert", label: tt("viewer.stateAlert") };
      case "ended_by_traveller":
      case "expired":
        return { cls: "badge-ended", label: tt("viewer.stateEnded") };
      default:
        return { cls: "badge-active", label: tt("viewer.stateActive") };
    }
  }

  function renderShell() {
    root.innerHTML = `
      <div class="screen">
        <div>${langSwitchHtml()}</div>
        <div class="card" style="flex-direction: row; justify-content: space-between; align-items: center;">
          <h1>${APP_NAME}</h1>
          <span class="badge" id="status-badge"></span>
        </div>
        <div id="alert-slot"></div>
        <div class="map-container" id="map"></div>
        <p class="muted" id="last-updated"></p>
        <div class="card" id="trip-card"></div>
        <div class="action-row">
          <a class="btn btn-danger call-link" id="call-112" href="tel:${OFFICIAL_EMERGENCY_NUMBER}">${tt(
      "common.call112"
    )}</a>
          <a class="btn btn-secondary call-link" id="call-traveller" href="#" style="display:none;"></a>
          <button class="btn btn-secondary" id="ack-btn" type="button">${tt("viewer.ackButton")}</button>
        </div>
        <div class="action-row">
          <button class="btn btn-secondary" id="mute-btn" type="button"></button>
          <button class="btn btn-secondary" id="leave-btn" type="button">${tt("viewer.leaveShare")}</button>
        </div>
        <p class="muted" id="expiry-note"></p>
      </div>`;

    wireLangSwitch(() => {
      renderShell();
      if (latestPayload) applyPayload(latestPayload);
    });

    mapView = new MapView("map");

    root.querySelector("#ack-btn")?.addEventListener("click", () => {
      ackRecipient(parts.shareToken, parts.recipientToken).catch(() => {});
      const btn = root.querySelector("#ack-btn") as HTMLButtonElement;
      btn.textContent = "✓ " + tt("viewer.ackButton");
      btn.disabled = true;
    });
    root.querySelector("#leave-btn")?.addEventListener("click", () => {
      leaveRecipient(parts.shareToken, parts.recipientToken).catch(() => {});
      leftShare = true;
      renderEnded("left");
    });
    updateMuteButton();
    root.querySelector("#mute-btn")?.addEventListener("click", () => {
      muted = !muted;
      localStorage.setItem(muteStorageKey, muted ? "1" : "0");
      updateMuteButton();
    });
  }

  function updateMuteButton() {
    const btn = root.querySelector("#mute-btn") as HTMLButtonElement | null;
    if (btn) btn.textContent = muted ? "🔇 Muted" : tt("viewer.muteNotifications");
  }

  function applyPayload(payload: TripUpdatePayload) {
    if (leftShare) return;
    const badge = statusBadge(payload);
    const badgeEl = root.querySelector("#status-badge");
    if (badgeEl) {
      badgeEl.className = `badge ${badge.cls}`;
      badgeEl.textContent = badge.label;
    }

    mapView?.update(
      payload.lat,
      payload.lon,
      (payload.trail ?? []).map((p) => ({ lat: p.lat, lon: p.lon }))
    );

    const lastUpdatedEl = root.querySelector("#last-updated");
    if (lastUpdatedEl) {
      lastUpdatedEl.textContent = tt("common.lastUpdated", { time: new Date(payload.t).toLocaleTimeString() });
    }

    const tripCardEl = root.querySelector("#trip-card");
    if (tripCardEl) {
      const icon = VEHICLE_ICONS[payload.vehicle.vehicleType] ?? "📍";
      const parts2: string[] = [`<strong>${icon} ${tt(`tripSetup.vehicle.${payload.vehicle.vehicleType}`)}</strong>`];
      if (payload.vehicle.vehicleNumber) parts2.push(`${payload.vehicle.vehicleNumber}`);
      if (payload.vehicle.driverName) parts2.push(`Driver: ${payload.vehicle.driverName}`);
      parts2.push(`→ ${payload.destinationLabel}`);
      if (payload.etaEpochMs) {
        parts2.push(tt("viewer.eta", { time: new Date(payload.etaEpochMs).toLocaleTimeString() }));
      }
      if (typeof payload.batteryPercent === "number") {
        parts2.push(tt("viewer.battery", { percent: payload.batteryPercent }));
      }
      tripCardEl.innerHTML = parts2.map((p) => `<p>${p}</p>`).join("");
    }

    const callTravellerEl = root.querySelector("#call-traveller") as HTMLAnchorElement | null;
    if (callTravellerEl) {
      if (payload.travellerPhoneForContacts) {
        callTravellerEl.style.display = "";
        callTravellerEl.href = `tel:${payload.travellerPhoneForContacts}`;
        callTravellerEl.textContent = tt("viewer.oneTapCall", {
          name: payload.travellerDisplayName ?? "traveller",
        });
      } else {
        callTravellerEl.style.display = "none";
      }
    }

    const alertSlot = root.querySelector("#alert-slot");
    if (alertSlot) {
      if (payload.activeAlert) {
        const reasonText = tt(`areYouOk.reasons.${payload.activeAlert.reason}`);
        alertSlot.innerHTML = `
          <div class="alert-banner" role="alert">
            <strong>${tt("viewer.guidanceTitle")}</strong>
            <p>${reasonText}</p>
            <p>${tt("viewer.guidanceDo", { name: payload.travellerDisplayName ?? "them" })}</p>
            <p>${tt("viewer.guidanceDont", { name: payload.travellerDisplayName ?? "them" })}</p>
          </div>`;
        if (!muted) beep();
      } else {
        alertSlot.innerHTML = "";
      }
    }

    const expiryEl = root.querySelector("#expiry-note");
    if (expiryEl) {
      expiryEl.textContent = tt("viewer.linkExpires", { time: new Date(payload.sharingExpiresAt).toLocaleString() });
    }
  }

  function beep() {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      osc.frequency.value = 880;
      osc.connect(ctx.destination);
      osc.start();
      setTimeout(() => {
        osc.stop();
        ctx.close();
      }, 300);
    } catch {
      // best-effort only; never block the UI on audio failing
    }
  }

  async function poll() {
    try {
      const status = await getTripStatus(parts.shareToken);
      relayStatus = status.status;
      expiresAt = status.expiresAt;
      if (status.status !== "active") {
        renderEnded(status.status);
        return;
      }
      const locs = await getLocationsSince(parts.shareToken, lastSeenCounter);
      for (const envelope of locs.points) {
        const result = decryptLocationUpdate(key, envelope, lastSeenCounter);
        if (result.ok && result.plaintextJson) {
          lastSeenCounter = envelope.counter;
          const payload = decodeTripUpdate(result.plaintextJson);
          if (payload) {
            latestPayload = payload;
            applyPayload(payload);
          }
        } else {
          console.warn("Payana Thunai viewer: dropped an update", result.reason);
        }
      }
    } catch (err) {
      console.warn("Payana Thunai viewer: poll failed", err);
    }
  }

  function startViewing() {
    renderShell();
    void poll();
    pollHandle = setInterval(poll, POLL_INTERVAL_MS);
  }

  if (localStorage.getItem(acceptedStorageKey) === "1") {
    startViewing();
  } else {
    renderConsent();
  }
}
