import { useEffect, useState } from "react";
import { Share, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const DISMISS_KEY = "zenfi_pwa_install_dismissed";

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    (window.navigator as any).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  // Exclui outros navegadores no iOS que não permitem "Adicionar à Tela de Início" tão direto quanto Safari
  return !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
}

export function IOSInstallBanner() {
  const [showIos, setShowIos] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  useEffect(() => {
    if (isStandaloneMode()) return;
    try {
      if (localStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      // ignore storage errors
    }

    if (isIosSafari()) {
      setShowIos(true);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, []);

  const dismiss = () => {
    setShowIos(false);
    setDeferredPrompt(null);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  const handleInstallPrompt = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice?.catch(() => {});
    dismiss();
  };

  if (!showIos && !deferredPrompt) return null;

  return (
    <div className="mb-4 rounded-2xl border border-primary/25 bg-primary/5 px-3.5 py-3 flex items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
          <Smartphone className="w-4 h-4" />
        </div>
        <div className="text-xs leading-relaxed">
          <p className="font-semibold text-foreground">Instale o Zenfi no celular</p>
          {showIos ? (
            <p className="text-muted-foreground text-[11px]">
              No Safari, toque em{" "}
              <span className="inline-flex items-center gap-0.5 font-semibold text-foreground">
                Compartilhar <Share className="w-3 h-3 inline" />
              </span>{" "}
              e depois em <strong className="text-foreground">Adicionar à Tela de Início</strong>.
            </p>
          ) : (
            <p className="text-muted-foreground text-[11px]">
              Adicione à tela inicial para abrir em tela cheia como aplicativo.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {deferredPrompt && (
          <Button size="sm" className="h-7 text-[11px] rounded-lg px-2.5" onClick={handleInstallPrompt}>
            Instalar
          </Button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dispensar aviso de instalação"
          className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
