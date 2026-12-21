"use client";

/**
 * Ditado por voz no navegador (Web Speech API), em português.
 *
 * Gratuito e sem servidor: quem transcreve é o próprio navegador. Funciona
 * no Chrome e no Edge do computador e no Chrome do Android. No iPhone o
 * suporte é parcial (depende da versão do iOS e do ditado da Siri estar
 * ligado) — por isso `suportado` existe, e a tela avisa quando é falso.
 *
 * O áudio não é guardado: só o texto chega ao CRM.
 */

import { useCallback, useEffect, useRef, useState } from "react";

type Estado = "parado" | "ouvindo" | "erro";

const MENSAGEM_ERRO: Record<string, string> = {
  "not-allowed": "O navegador bloqueou o microfone. Libere o acesso no cadeado ao lado do endereço do site.",
  "service-not-allowed": "O navegador bloqueou o microfone. Libere o acesso no cadeado ao lado do endereço do site.",
  "audio-capture": "Nenhum microfone encontrado.",
  "network": "O ditado precisa de internet e a conexão falhou. Tente de novo.",
  "no-speech": "Não ouvi nada. Fale mais perto do microfone.",
  "aborted": "",
};

/**
 * Descobre por que o microfone falhou. Devolve a mensagem certa, ou null
 * para manter a mensagem padrão.
 */
async function diagnosticarMicrofone(): Promise<string | null> {
  try {
    const microfones = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === "audioinput"
    ).length;
    if (microfones === 0) {
      return (
        "Nenhum microfone disponível neste computador. Confira se há um conectado e, no Windows, " +
        "em Configurações › Privacidade e segurança › Microfone, ligue o acesso para os aplicativos."
      );
    }
    const estado = await navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((r) => r.state)
      .catch(() => null);
    if (estado === "granted") {
      return (
        "O site tem permissão, mas o microfone não respondeu. Ele pode estar em uso por outro programa " +
        "ou bloqueado pelo Windows (Configurações › Privacidade e segurança › Microfone)."
      );
    }
  } catch {
    /* sem como diagnosticar — fica a mensagem padrão */
  }
  return null;
}

export function useDitado({ onFinal }: { onFinal?: (texto: string) => void } = {}) {
  const [suportado, setSuportado] = useState(true);
  const [estado, setEstado] = useState<Estado>("parado");
  const [parcial, setParcial] = useState("");
  const [erro, setErro] = useState("");

  const recRef = useRef<any>(null);
  const querOuvir = useRef(false);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  useEffect(() => {
    const Rec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Rec) {
      setSuportado(false);
      return;
    }
    const rec = new Rec();
    rec.lang = "pt-BR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onresult = (e: any) => {
      let interino = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          const t = r[0].transcript.trim();
          if (t) onFinalRef.current?.(t);
        } else {
          interino += r[0].transcript;
        }
      }
      setParcial(interino);
    };

    rec.onerror = (e: any) => {
      const msg = MENSAGEM_ERRO[e.error] ?? "O ditado parou com um erro. Tente de novo.";
      if (e.error === "no-speech" || e.error === "aborted") {
        if (msg) setErro(msg);
        return; // o onend decide se reinicia
      }
      querOuvir.current = false;
      setEstado("erro");
      setErro(msg);
      // "not-allowed" é o mesmo erro para duas causas diferentes: o usuário
      // negou o site, ou o computador não tem microfone disponível (nenhum
      // ligado, ou o Windows bloqueia o acesso dos apps). Na segunda, mandar
      // a pessoa ao cadeado do site não resolve nada — então confere qual é.
      if (e.error === "not-allowed" || e.error === "audio-capture") {
        diagnosticarMicrofone().then((m) => m && setErro(m));
      }
    };

    // O Chrome encerra sozinho depois de alguns segundos de silêncio. Se o
    // usuário não pediu para parar, retoma — senão o ditado "morre" no meio
    // de uma pausa para pensar.
    rec.onend = () => {
      setParcial("");
      if (querOuvir.current) {
        try { rec.start(); return; } catch { /* já estava iniciando */ }
      }
      setEstado((s) => (s === "erro" ? s : "parado"));
    };

    recRef.current = rec;
    return () => {
      querOuvir.current = false;
      try { rec.abort(); } catch { /* nada */ }
    };
  }, []);

  const iniciar = useCallback(() => {
    if (!recRef.current) return;
    setErro("");
    querOuvir.current = true;
    try {
      recRef.current.start();
      setEstado("ouvindo");
    } catch {
      // start() duas vezes seguidas lança; nesse caso já está ouvindo
      setEstado("ouvindo");
    }
  }, []);

  const parar = useCallback(() => {
    querOuvir.current = false;
    try { recRef.current?.stop(); } catch { /* nada */ }
    setEstado("parado");
  }, []);

  return { suportado, ouvindo: estado === "ouvindo", parcial, erro, iniciar, parar };
}
