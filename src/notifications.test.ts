import { beforeEach, describe, expect, it } from "vitest";
import { clearNotifications, getNotifications, inferNotificationLevel, markAllRead, pushNotification, unreadCount } from "./notifications";
import { shouldShowChangelog } from "./changelogModal";

beforeEach(() => {
  clearNotifications();
});

describe("notifications & changelogModal", () => {
  it("infiere niveles de severidad a partir del mensaje", () => {
    expect(inferNotificationLevel("Error al guardar el archivo")).toBe("error");
    expect(inferNotificationLevel("No se pudo conectar con GitHub")).toBe("error");
    expect(inferNotificationLevel("Aviso: el servidor tardó demasiado")).toBe("warn");
    expect(inferNotificationLevel("Archivo guardado correctamente")).toBe("info");
  });

  it("acumula historial, deduplica mensajes consecutivos rápidos y gestiona leídos", () => {
    const a = pushNotification("Guardado", "info", "Editor", 1000);
    const dup = pushNotification("Guardado", "info", "Editor", 1500);
    expect(dup?.id).toBe(a?.id);
    expect(getNotifications()).toHaveLength(1);

    pushNotification("Error de compilación", "error", "LSP", 4000);
    expect(getNotifications()).toHaveLength(2);
    expect(unreadCount()).toBe(2);

    markAllRead();
    expect(unreadCount()).toBe(0);

    clearNotifications();
    expect(getNotifications()).toHaveLength(0);
  });

  it("decide correctamente cuándo mostrar el modal de novedades", () => {
    expect(shouldShowChangelog("0.2.3", "0.2.2")).toBe(true);
    expect(shouldShowChangelog("0.2.3", "0.2.3")).toBe(false);
    expect(shouldShowChangelog("", "0.2.2")).toBe(false);
  });
});
