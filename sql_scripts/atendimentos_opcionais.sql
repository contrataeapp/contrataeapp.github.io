create table public.atendimento_orcamentos (
    lead_id uuid primary key references public.contact_leads(id) on delete cascade,
    empresa text not null,
    descricao text not null,
    valor numeric(12,2) not null check (valor >= 0),
    data_servico date,
    dias numeric(5,1) check (dias > 0 and mod(dias,0.5)=0),
    fim_previsto date,
    observacoes text not null default '',
    motivo_prazo text not null default '',
    etapa text not null check (etapa in ('orcado','combinado','concluido','cancelado')),
    recebido numeric(12,2) not null default 0 check (recebido >= 0 and recebido <= valor),
    versao integer not null default 1,
    emitido_em timestamptz not null default now(),
    atualizado_em timestamptz not null default now()
);
create table public.atendimento_confirmacoes (
    lead_id uuid primary key references public.contact_leads(id) on delete cascade,
    resultado text not null check (resultado in ('completo','incompleto','nao_realizado')),
    valor numeric(12,2) check (valor >= 0),
    relato text not null default '',
    confirmado_em timestamptz not null default now()
);
create table public.atendimento_historico (
    id bigint generated always as identity primary key,
    lead_id uuid not null references public.contact_leads(id) on delete cascade,
    tipo text not null,
    dados jsonb not null,
    registrado_em timestamptz not null default now()
);
create index atendimento_historico_lead_idx on public.atendimento_historico(lead_id, registrado_em);
create function public.registrar_atendimento_historico() returns trigger language plpgsql set search_path='' as $$
begin
    insert into public.atendimento_historico(lead_id,tipo,dados) values (new.lead_id,tg_table_name,to_jsonb(new));
    return new;
end $$;
create trigger orcamento_historico after insert or update on public.atendimento_orcamentos for each row execute function public.registrar_atendimento_historico();
create trigger confirmacao_historico after insert on public.atendimento_confirmacoes for each row execute function public.registrar_atendimento_historico();
alter table public.atendimento_orcamentos enable row level security;
alter table public.atendimento_confirmacoes enable row level security;
alter table public.atendimento_historico enable row level security;
revoke all on public.atendimento_orcamentos,public.atendimento_confirmacoes,public.atendimento_historico from anon, authenticated, public;
grant select,insert,update on public.atendimento_orcamentos to service_role;
grant select,insert on public.atendimento_confirmacoes,public.atendimento_historico to service_role;
grant usage on sequence public.atendimento_historico_id_seq to service_role;
create function public.resumo_atendimentos() returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_build_object(
'Visitas aos perfis',(select count(*) from public.professional_profile_events where event_type='profile_view'),
'Cliques em contratar',(select count(*) from public.professional_profile_events where event_type='contact_click'),
'Solicitações registradas',(select count(*) from public.contact_leads),
'Fichas com orçamento',(select count(*) from public.atendimento_orcamentos),
'Serviços combinados em andamento',(select count(*) from public.atendimento_orcamentos where etapa='combinado'),
'Serviços concluídos pelo profissional',(select count(*) from public.atendimento_orcamentos where etapa='concluido'),
'Desfechos informados pelos clientes',(select count(*) from public.atendimento_confirmacoes),
'Recebimentos informados (R$)',(select coalesce(sum(recebido),0) from public.atendimento_orcamentos))
$$;
revoke all on function public.resumo_atendimentos() from anon,authenticated,public;
grant execute on function public.resumo_atendimentos() to service_role;
