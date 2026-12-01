import { Button } from "@/components/ui/button";
import { useBotConnection } from "@/hooks/use-supabase";
import { motion } from "framer-motion";
import { Bot, Check, Copy, ExternalLink, Loader2, Unlink } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const TELEGRAM_BOT_USERNAME = "ZenfiAgente_bot";
const TELEGRAM_BOT_URL = `https://t.me/${TELEGRAM_BOT_USERNAME}`;

export function ConnectAICard({ delay = 0 }: { delay?: number }) {
  const {
    data,
    loading,
    generating,
    isConnected,
    isPending,
    generateCode,
    disconnect,
  } = useBotConnection();
  const [copied, setCopied] = useState(false);

  const isExpired = !!data && !isConnected && !isPending;

  const handleGenerate = async () => {
    try {
      const result = await generateCode();
      if (!result) {
        toast.error("Erro ao gerar o código. Tente novamente.");
      }
    } catch {
      toast.error("Erro ao gerar o código. Tente novamente.");
    }
  };

  const handleCopy = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.connection_code);
      setCopied(true);
      toast.success("Código copiado!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar o código.");
    }
  };

  const handleDisconnect = async () => {
    await disconnect();
    toast.success("Bot desconectado.");
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="p-5 rounded-xl border bg-card"
    >
      <div className="flex items-center gap-3 mb-4">
        <div className="w-8 h-8 rounded-xl bg-secondary flex items-center justify-center">
          <Bot className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm font-medium">Conectar IA</h2>
          <p className="text-xs text-muted-foreground">
            Converse com o Zenfi pelo Telegram
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        </div>
      ) : isConnected ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-500">
            <Check className="w-4 h-4" />
            Conectado
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Seu Telegram está vinculado ao Zenfi. Você pode conversar com a IA
            por lá a qualquer momento.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="text-xs rounded-lg flex items-center gap-2"
            onClick={handleDisconnect}
          >
            <Unlink className="w-3.5 h-3.5" />
            Desconectar
          </Button>
        </div>
      ) : isPending ? (
        <div className="space-y-4">
          <div>
            <p className="text-xs text-muted-foreground mb-2">
              Seu código de conexão:
            </p>
            <div className="flex items-center gap-2">
              <div className="flex-1 text-center py-3 rounded-lg bg-secondary text-2xl font-semibold tracking-[0.3em] font-mono">
                {data!.connection_code}
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 rounded-lg shrink-0"
                onClick={handleCopy}
              >
                {copied ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </Button>
            </div>
          </div>

          <ol className="text-xs text-muted-foreground space-y-1.5 leading-relaxed list-decimal list-inside">
            <li>Abra o Telegram.</li>
            <li>
              Procure o bot{" "}
              <span className="font-medium text-foreground">
                @{TELEGRAM_BOT_USERNAME}
              </span>{" "}
              (ou use o link abaixo).
            </li>
            <li>Envie /start e cole o código quando for pedido.</li>
          </ol>

          <Button
            variant="outline"
            size="sm"
            className="text-xs rounded-lg flex items-center gap-2 w-full"
            onClick={() => window.open(TELEGRAM_BOT_URL, "_blank")}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Abrir bot no Telegram
          </Button>

          <div className="flex items-center gap-2 text-xs text-muted-foreground justify-center pt-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Aguardando conexão...
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {isExpired
              ? "O código anterior expirou. Gere um novo para vincular seu Telegram."
              : "Gere um código para vincular sua conta ao bot do Zenfi no Telegram e conversar com a IA por lá."}
          </p>
          <Button
            size="sm"
            className="text-xs rounded-lg flex items-center gap-2"
            onClick={handleGenerate}
            disabled={generating}
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Bot className="w-3.5 h-3.5" />
            )}
            Gerar código de conexão
          </Button>
        </div>
      )}
    </motion.div>
  );
}
