(() => {
    const one = id => document.getElementById(id);
    const records = Array.from(document.querySelectorAll('.record'));
    const money = value => Number(value).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
    const formatDate = value => value.split('-').reverse().join('/');
    const iso = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    const today = iso(new Date());
    const labels = {orcado:'Orçamento',combinado:'Combinado',concluido:'Concluído',cancelado:'Cancelado'};
    const text = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const current = () => records.filter(item=>!item.hidden);
    function filter(){
        const query=text(one('search').value.trim());
        let estimated=0, agreed=0, received=0;
        const scheduled=[];
        for(const item of records){
            const d=item.dataset;
            item.hidden=!text(d.name+' '+d.category).includes(query)||(one('from').value && d.day<one('from').value)||(one('to').value && d.day>one('to').value);
            if(item.hidden) continue;
            if(d.stage==='orcado') estimated+=Number(d.value);
            if(['combinado','concluido'].includes(d.stage)) agreed+=Number(d.value);
            received+=Number(d.received);
            if(d.stage==='combinado' && d.date) scheduled.push(item);
            if(d.stage==='combinado' && d.end) {
                const distance=(Date.parse(d.end)-Date.parse(today))/86400000;
                item.querySelector('.deadline').textContent=distance<0?'Prazo informado já passou. Atualize o andamento.':distance<=2?'Prazo próximo. Confira a previsão com o cliente.':'';
            }
        }
        one('matches').textContent=current().length+' atendimento(s) no período.';
        if(!one('agenda')) return;
        one('estimated').textContent=money(estimated); one('agreed').textContent=money(agreed); one('received').textContent=money(received);
        const agenda=one('agenda'); agenda.replaceChildren();
        scheduled.sort((a,b)=>a.dataset.date.localeCompare(b.dataset.date)).forEach(item=>{
            const li=document.createElement('li'), link=document.createElement('a');
            link.href='#'+item.id;
            link.textContent=formatDate(item.dataset.date)+' · '+item.dataset.name+' · '+item.dataset.category;
            link.addEventListener('click',()=>{item.firstElementChild.open=true;});
            li.append(link);agenda.append(li);
        });
        if(!scheduled.length) agenda.textContent='Nenhum serviço combinado com data neste período.';
    }
    for(const id of ['search','from','to']) one(id).addEventListener('input',()=>{if(id!=='search') one('period').value='';filter();});
    one('period').addEventListener('change',event=>{
        const mode=event.target.value;
        if(!mode) return;
        let start=new Date(),end=new Date();
        if(mode==='week'){ start.setDate(start.getDate()-(start.getDay()+6)%7);end=new Date(start);end.setDate(start.getDate()+6); }
        if(mode==='month'){start.setDate(1);end=new Date(start.getFullYear(),start.getMonth()+1,0);}
        one('from').value=mode==='all'?'':iso(start);one('to').value=mode==='all'?'':iso(end);filter();
    });
    const headings=['Data','Cliente','Profissão','Situação','Valor','Recebido'];
    const reportRows=()=>current().map(({dataset:d})=>[formatDate(d.day),d.name,d.category,labels[d.stage]||'Contato',Number(d.value).toFixed(2).replace('.',','),Number(d.received).toFixed(2).replace('.',',')]);
    one('csv')?.addEventListener('click',()=>{
        const cell=value=>'"'+String(value).replace(/^([\s]*[=+@-])/,"'$1").replace(/"/g,'""')+'"';
        const content=[headings,...reportRows()].map(row=>row.map(cell).join(';')).join('\r\n');
        const url=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/csv;charset=utf-8'}));
        const link=document.createElement('a');link.download='atendimentos.csv';link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    function printSection(section){
        section.classList.add('print-target');window.print();section.classList.remove('print-target');
    }
    one('report')?.addEventListener('click',()=>{
        const section=one('report-copy');section.replaceChildren();
        const title=document.createElement('h2');title.textContent='Relatório de atendimentos';section.append(title);
        const table=document.createElement('table');
        for(const row of [headings,...reportRows()]){
            const tr=table.insertRow();for(const value of row) tr.insertCell().textContent=value;
        }
        section.append(table);section.hidden=false;printSection(section);section.hidden=true;
    });
    const share=message=>window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
    document.addEventListener('click',event=>{
        const item=event.target.closest('.record');
        if(!item) return;
        if(event.target.closest('[data-print]')) printSection(item.querySelector('.document'));
        if(event.target.closest('[data-share]')) share(item.querySelector('.document').innerText.split('Assinatura do profissional')[0].trim());
        if(event.target.closest('[data-preview]')){
            const f=item.querySelector('.quote').elements;
            one('preview-copy').textContent=[f.empresa.value,'Cliente: '+item.dataset.name,item.dataset.category,f.descricao.value||'Descrição do serviço',money(f.valor.value||0),'Data: '+(f.data_servico.value?formatDate(f.data_servico.value):'A combinar'),f.observacoes.value].join('\n');
            one('preview').showModal();
        }
    });
    document.querySelectorAll('.quote').forEach(form=>{
        const f=form.elements;
        const update=()=>{if(!f.data_servico.value||!(Number(f.dias.value)>0)) return;const end=new Date(f.data_servico.value+'T12:00:00');end.setDate(end.getDate()+Math.ceil(Number(f.dias.value))-1);f.fim_previsto.value=iso(end);};
        f.data_servico.addEventListener('change',update);f.dias.addEventListener('change',update);
    });
    one('close-preview').onclick=()=>one('preview').close();
    one('pix')?.addEventListener('submit',e=>{e.preventDefault();const f=e.target.elements;share('Dados para Pix\nFavorecido: '+f.nome.value.trim()+'\nChave: '+f.chave.value.trim());});
    const calc=one('calculator');
    if(calc){
        const f=calc.elements;
        f.kind.onchange=()=>{const labels={percent:['Valor base (R$)','Porcentagem (%)'],area:['Comprimento (m)','Largura (m)'],paint:['Área a pintar (m²)','Rendimento da tinta (m²/L)']};
            [one('first-label').textContent,one('second-label').textContent]=labels[f.kind.value];calc.querySelector('output').textContent='';};
        calc.onsubmit=e=>{e.preventDefault();const a=Number(f.first.value),b=Number(f.second.value);
            const value=f.kind.value==='area'?a*b:f.kind.value==='percent'?a*b/100:a/b;
            calc.querySelector('output').textContent=!Number.isFinite(value)?'Informe rendimento maior que zero.':f.kind.value==='percent'?money(value):value.toLocaleString('pt-BR',{maximumFractionDigits:3})+(f.kind.value==='area'?' m²':' L');};
    }
    function openAnchor(){const record=one(location.hash.slice(1));if(record?.classList.contains('record')) record.firstElementChild.open=true;}
    window.addEventListener('hashchange',openAnchor);openAnchor();filter();
})();
