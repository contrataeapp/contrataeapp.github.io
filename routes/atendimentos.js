const express = require('express');
const { requireAuth, requireProfessional, requireAdmin } = require('../middlewares/authMiddleware');
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const stages = { orcado:'Orçamento', combinado:'Combinado', concluido:'Concluído', cancelado:'Cancelado' };
const outcomes = { completo:'Completo', incompleto:'Incompleto', nao_realizado:'Não realizado' };
const range = (value, max) => typeof value === 'string' && value.trim().length <= max;
const money = value => typeof value === 'string' && /^\d{1,10}(\.\d{1,2})?$/.test(value);
function dateValid(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T12:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
function data(result) { if (result.error) throw result.error; return result.data; }
module.exports = db => {
    const router = express.Router();
    const fields = 'id,client_name,client_id,professional_id,professional_category,status,contacted_at,atendimento_orcamentos(*),atendimento_confirmacoes(*)';
    function filterRole(query,req,professional) {
        return query.eq(professional ? 'professional_id' : 'client_id', req.session.userId);
    }
    async function find(req,professional) {
        if (!uuid.test(req.params.id)) return null;
        return data(await filterRole(db.from('contact_leads').select(fields).eq('id',req.params.id),req,professional).maybeSingle());
    }
    router.get(['/profissional/caderno','/cliente/caderno'],requireAuth,wrap(async (req,res) => {
        const professional = req.path.startsWith('/profissional');
        if (professional && req.session.userType !== 'professional') return res.sendStatus(403);
        const rows = [];
        for (let start=0;;start+=200) {
            const page=data(await filterRole(db.from('contact_leads').select(fields),req,professional)
                .order('contacted_at',{ascending:false}).order('id').range(start,start+199));
            rows.push(...page);
            if (page.length < 200) break;
        }
        res.set('Cache-Control','private, no-store').render('caderno',{rows,professional,stages,outcomes});
    }));
    router.post('/profissional/caderno/:id',requireProfessional,wrap(async (req,res) => {
        const lead = await find(req,true);
        if (!lead) return res.sendStatus(404);
        const b=req.body, old=lead.atendimento_orcamentos;
        if (!range(b.empresa,160)||!b.empresa.trim()||!range(b.descricao,4000)||!b.descricao.trim()||
            !range(b.observacoes,2000)||!range(b.motivo_prazo,500)||!money(b.valor)||!money(b.recebido)||
            Number(b.recebido)>Number(b.valor)||!Object.hasOwn(stages,b.etapa)||
            (b.data_servico&&!dateValid(b.data_servico))||(b.fim_previsto&&!dateValid(b.fim_previsto))||
            (b.fim_previsto&&(!b.data_servico||b.fim_previsto<b.data_servico))||
            (b.dias && (!/^\d{1,4}(\.[05])?$/.test(b.dias)||Number(b.dias)<=0))||
            (b.etapa==='orcado' && Number(b.recebido)>0)) return res.status(400).send('Confira os dados, o período e os valores do orçamento.');
        if (old?.fim_previsto && b.fim_previsto>old.fim_previsto && !b.motivo_prazo.trim()) return res.status(400).send('Informe o motivo da prorrogação.');
        const version=Number(b.versao);
        if (version !== (old?.versao || 0)) return res.status(409).send('O orçamento foi alterado. Reabra a ficha antes de editar.');
        const values={empresa:b.empresa.trim(),descricao:b.descricao.trim(),observacoes:b.observacoes.trim(),
            motivo_prazo:b.motivo_prazo.trim(),valor:b.valor,recebido:b.recebido,etapa:b.etapa,
            data_servico:b.data_servico||null,dias:b.dias||null,fim_previsto:b.fim_previsto||null,
            versao:version+1,atualizado_em:new Date().toISOString()};
        const table=db.from('atendimento_orcamentos');
        const result=await (old ? table.update(values).eq('lead_id',lead.id).eq('versao',version) :
            table.insert({...values,lead_id:lead.id})).select('lead_id').maybeSingle();
        if (result.error?.code==='23505'||(!result.error&&!result.data)) return res.status(409).send('Outro registro foi salvo. Reabra a ficha.');
        data(result);
        res.redirect(303,'/profissional/caderno#f-'+lead.id);
    }));
    router.post('/cliente/caderno/:id',requireAuth,wrap(async (req,res) => {
        const lead=await find(req,false);
        if (!lead) return res.sendStatus(404);
        const {resultado,valor,relato}=req.body;
        if (!Object.hasOwn(outcomes,resultado)||(valor&&!money(valor))||!range(relato,2000)) return res.sendStatus(400);
        const result=await db.from('atendimento_confirmacoes').insert({lead_id:lead.id,resultado,valor:valor||null,relato:relato.trim()});
        if (result.error?.code!=='23505') data(result);
        res.redirect(303,'/cliente/caderno#f-'+lead.id);
    }));
    router.get('/admin/atividade',requireAdmin,wrap(async (req,res) => {
        const metrics=data(await db.rpc('resumo_atendimentos'));
        res.set('Cache-Control','private, no-store').render('atividade',{metrics});
    }));
    router.use((err,req,res,next)=>{
        console.error('Caderno de atendimentos:',err.code||err.name);
        res.status(503).send('O caderno de atendimentos está indisponível. Volte ao painel e tente novamente.');
    });
    return router;
};
