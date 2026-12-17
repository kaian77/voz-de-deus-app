// Estrutura de dados do app — espelha as tabelas passeio_* do Supabase (supabase/migrations/20261217000000_passeios.sql)
export type ServicoId = "avulso" | "duplo" | "mensal3" | "mensal5";
export type StatusAgendamento = "pendente" | "confirmado" | "em_andamento" | "concluido" | "cancelado";
export type StatusPasseio = "em_andamento" | "pausa_agua" | "pausa" | "finalizado";

export interface Agendamento {
  id: string;
  token?: string; // só aparece para o passeador (link do tutor)
  servico: ServicoId;
  pets: string;
  raca_porte: string;
  endereco: string;
  data: string; // AAAA-MM-DD
  horario: string; // HH:MM
  observacoes: string;
  tutor_nome: string;
  tutor_telefone: string;
  status: StatusAgendamento;
  pago?: boolean;
  passeio_id: string | null;
  created_at: string;
}

export interface Passeio {
  id: string;
  agendamento_id: string;
  status: StatusPasseio;
  iniciado_em: string;
  finalizado_em: string | null;
  distancia_m: number;
  duracao_s: number | null;
  ultima_lat: number | null;
  ultima_lng: number | null;
  midias_apagadas?: boolean;
}

/** Ponto do GPS (tabela passeio_pontos): latitude, longitude e timestamp em ms */
export interface Ponto {
  latitude: number;
  longitude: number;
  ts: number;
  precisao?: number | null;
}

export interface Midia {
  id: string;
  passeio_id: string;
  tipo: "foto" | "video";
  url: string;
  legenda: string;
  created_at: string;
}
