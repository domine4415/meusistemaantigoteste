const state = {
    planoAtivoId: null,
    catalogoCompleto: [],
    disciplinaSelecionada: null,
    coresDesempenho: { ruim: '#e74c3c', medio: '#f1c40f', bom: '#2ecc71' },
    topicosDesempenhoData: [],
    calendarYear: new Date().getFullYear(),
    disciplinasParaPlanejamento: [],
    disciplinasComPesos: [],
    dataSemanaAtual: new Date(),
    // Estado do Cronômetro
    timerInterval: null,
    timerSeconds: 0,
    isTimerRunning: false,
    timerCurrentActivity: { disciplina: '', topico: '' }
};

let activeAutocompleteInput = null;

document.addEventListener("click", function(e) {
    if (activeAutocompleteInput && e.target !== activeAutocompleteInput && !e.target.closest('.autocomplete-items')) {
        closeAllLists();
    }
});

let planoDetalhesCache = null;
let planejamentoSemanalAtual = {};
let editingItem = null;

let chartDesempenhoPorDisciplinaInstance = null;
let chartTempoQuestoesMensalInstance = null;
let chartTempoEstudoSemanalInstance = null;
let chartTempoPorDisciplinaInstance = null;
let chartHorasEstudoDiaInstance = null;
let chartDesempenhoGeralSimuladosInstance = null;


function getStartOfWeek(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    const day = d.getDay();
    const diff = d.getDate() - (day === 0 ? 6 : day - 1);
    d.setDate(diff);
    return d;
}

function formatDateToISO(date) {
    return date.toISOString().split('T')[0];
}

function mudarSemanaPlanejamento(offset) {
    const novaData = new Date(state.dataSemanaAtual);
    novaData.setDate(novaData.getDate() + (offset * 7));
    state.dataSemanaAtual = novaData;
    carregarPlanejamentoSemanal();
}

function mostrarTela(id) {
    document.querySelectorAll('.content .tela').forEach(t => {
        t.style.display = 'none';
        t.classList.remove('ativo');
    });

    const telaParaMostrar = document.getElementById(id);
    if (telaParaMostrar) {
        setTimeout(() => {
            telaParaMostrar.style.display = 'block';
            telaParaMostrar.classList.add('ativo');
        }, 10);
    }

    document.querySelectorAll('.sidebar a').forEach(a => a.classList.remove('active'));

    if (id.startsWith('disciplina-detalhes')) {
        document.getElementById('nav-disciplinas')?.classList.add('active');
    } else {
        const navElement = document.getElementById(`nav-${id.split('-')[0]}`);
        if (navElement) {
            navElement.classList.add('active');
        } else {
            document.getElementById('nav-home')?.classList.add('active');
        }
    }

    if (id === 'painel') carregarTudo();
    if (id === 'planos') carregarMeusPlanos();
    if (id === 'filtros-plano') carregarCatalogoPlanos();
    if (id === 'planejamento-semanal') carregarPlanejamentoSemanal();
    if (id === 'estatisticas') carregarEstatisticas();
    if (id === 'simulados') carregarSimulados();
    if (id === 'edital') carregarEditalVerticalizado();
    if (id === 'disciplinas') carregarTelaDisciplinas();
    if (id === 'historico') carregarHistorico();
    if (id === 'revisoes') carregarRevisoesPorStatus('programadas');
}


async function carregarTelaDisciplinas() {
    const container = document.getElementById('lista-disciplinas-container');
    container.innerHTML = '<p>Carregando disciplinas...</p>';

    if (!state.planoAtivoId) {
        container.innerHTML = '<p>Nenhum plano ativo. Ative um plano para gerenciar as disciplinas.</p>';
        return;
    }

    try {
        const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
        if (!res.ok) throw new Error('Falha ao carregar dados do plano.');
        const data = await res.json();

        planoDetalhesCache = data;
        container.innerHTML = '';

        if (!data.disciplinas || data.disciplinas.length === 0) {
            container.innerHTML = '<p>Nenhuma disciplina encontrada neste plano.</p>';
            return;
        }

        const grid = document.createElement('div');
        grid.className = 'disciplinas-grid-container';

        const actionCard = document.createElement('div');
        actionCard.className = 'disciplina-action-card';
        actionCard.innerHTML = `
            <button class="action-button" id="btn-visualizar-disciplina" disabled>
                <i class="bi bi-eye"></i>
                <span>Visualizar</span>
            </button>
            <button class="action-button" id="btn-editar-disciplina" disabled>
                <i class="bi bi-pencil"></i>
                <span>Editar</span>
            </button>
            <button class="action-button" id="btn-remover-disciplina" disabled>
                <i class="bi bi-trash"></i>
                <span>Remover</span>
            </button>
        `;
        grid.appendChild(actionCard);

        data.disciplinas.forEach(disciplina => {
            const card = document.createElement('div');
            card.className = 'disciplina-info-card';
            card.dataset.disciplinaNome = disciplina.nome;

            card.innerHTML = `
                <h3 class="disciplina-card-title">${disciplina.nome}</h3>
                <div class="disciplina-card-stats">
                    <div class="stat-item">
                        <span class="value">${disciplina.topicos_estudados}</span>
                        <span class="label">Tópicos Estudados</span>
                    </div>
                    <div class="stat-item">
                        <span class="value">${disciplina.topicos_totais}</span>
                        <span class="label">Tópicos Totais</span>
                    </div>
                    <div class="stat-item">
                        <span class="value">${disciplina.stats.questoes}</span>
                        <span class="label">Questões Resolvidas</span>
                    </div>
                </div>
            `;
            grid.appendChild(card);
        });

        container.appendChild(grid);

        document.querySelectorAll('.disciplina-info-card').forEach(card => {
            card.addEventListener('click', () => {
                const selecionadoAnterior = document.querySelector('.disciplina-info-card.selected');
                if (selecionadoAnterior) {
                    selecionadoAnterior.classList.remove('selected');
                }
                card.classList.add('selected');
                state.disciplinaSelecionada = card.dataset.disciplinaNome;

                const btnView = document.getElementById('btn-visualizar-disciplina');
                const btnEdit = document.getElementById('btn-editar-disciplina');
                const btnRemove = document.getElementById('btn-remover-disciplina');

                btnView.disabled = false;
                btnEdit.disabled = false;
                btnRemove.disabled = false;

                btnView.onclick = () => mostrarDetalhesDisciplina(state.disciplinaSelecionada);
                btnEdit.onclick = () => abrirModalEditarDisciplina(state.disciplinaSelecionada);
                btnRemove.onclick = () => confirmarRemocaoDisciplina(state.disciplinaSelecionada);
            });
        });

    } catch (error) {
        console.error('Erro ao carregar disciplinas:', error);
        container.innerHTML = '<p style="color: #e74c3c;">Erro ao carregar as disciplinas.</p>';
    }
}

function confirmarRemocaoDisciplina(disciplinaNome) {
    if (!disciplinaNome) {
        alert("Nenhuma disciplina selecionada.");
        return;
    }
    const mensagem = `Tem certeza que deseja remover a disciplina "${disciplinaNome}"? Todo o progresso e histórico de estudos associados a ela serão perdidos permanentemente.`;

    mostrarConfirmacao(mensagem, () => {
        removerDisciplina(disciplinaNome);
    });
}

async function removerDisciplina(disciplinaNome) {
    try {
        const res = await fetch('/api/disciplinas/remover', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                planoId: state.planoAtivoId,
                disciplinaNome: disciplinaNome
            })
        });

        if (res.ok) {
            alert('Disciplina removida com sucesso!');
            planoDetalhesCache = null;
            carregarTelaDisciplinas();
            carregarTudo();
        } else {
            throw new Error('Falha ao remover a disciplina no servidor.');
        }
    } catch (error) {
        console.error('Erro ao remover disciplina:', error);
        alert('Não foi possível remover a disciplina.');
    }
}

function abrirModalAddDisciplina() {
    document.getElementById('add-disciplina-nome').value = '';
    document.getElementById('add-disciplina-topicos').value = '';
    document.getElementById('modal-add-disciplina').style.display = 'flex';
}

function fecharModalAddDisciplina() {
    document.getElementById('modal-add-disciplina').style.display = 'none';
}

async function salvarNovaDisciplina() {
    const nome = document.getElementById('add-disciplina-nome').value.trim();
    const topicosTexto = document.getElementById('add-disciplina-topicos').value.trim();

    if (!nome) {
        alert('O nome da disciplina é obrigatório.');
        return;
    }

    const topicos = topicosTexto.split('\n').filter(topico => topico.trim() !== '');

    const dados = {
        planoId: state.planoAtivoId,
        nomeDisciplina: nome,
        topicos: topicos
    };

    try {
        const res = await fetch('/api/disciplinas/adicionar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dados)
        });

        if (res.ok) {
            alert('Nova disciplina adicionada com sucesso!');
            fecharModalAddDisciplina();
            planoDetalhesCache = null;
            carregarTelaDisciplinas();
            carregarTudo();
        } else {
            const erro = await res.json();
            alert(`Erro: ${erro.error}`);
        }
    } catch (error) {
        console.error('Erro ao adicionar disciplina:', error);
        alert('Não foi possível adicionar a nova disciplina.');
    }
}

async function carregarMissaoDeHoje() {
    const listaContainer = document.getElementById('missao-de-hoje-lista');
    if (!listaContainer) return;
    listaContainer.innerHTML = '<li>Carregando sua missão diária...</li>';

    try {
        const response = await fetch(`/api/planejamento/hoje?t=${new Date().getTime()}`);
        if (!response.ok) throw new Error('Falha ao carregar a missão de hoje.');
        
        const atividades = await response.json();
        
        const atividadesAtivas = atividades.filter(item => item.status !== 'concluido' && item.status !== 'ignoradas');

        if (atividadesAtivas.length === 0) {
            listaContainer.innerHTML = '<li>Nenhuma missão agendada para hoje.</li>';
            return;
        }

        listaContainer.innerHTML = '';
        atividadesAtivas.forEach(item => {
    const li = document.createElement('li');
    const tipoEstudoTag = item.tipo_estudo ? `<span class="tag-estudo tag-${item.tipo_estudo.toLowerCase()}" style="margin-left: 5px;">${item.tipo_estudo}</span>` : '';
    const topicoFormatado = item.topico ? ` - <strong>${item.topico}</strong>` : '';

    li.innerHTML = `
    <div class="item-info">
        <span class="item-titulo item-titulo-highlight">${item.disciplina}${topicoFormatado}</span>
        <div class="item-detalhes">
            ${tipoEstudoTag}
            <span class="progresso-tempo"><i class="bi bi-clock"></i> ${item.tempo_estimado_minutos}min</span>
        </div>
    </div>
    <div class="item-actions" style="margin-left: auto;">
        <button onclick="iniciarEstudoAPartirDoPlanejamento('${item.disciplina}', '${item.topico || ''}')" title="Iniciar Cronômetro">
            <i class="bi bi-play-circle"></i>
        </button>
        <button onclick="abrirModalEstudoParaItemPlanejado('${item.disciplina}', '${item.topico || ''}', ${item.tempo_estimado_minutos}, '${item.tipo_estudo}')">
            <i class="bi bi-plus-circle"></i>
        </button>
    </div>
`;
    listaContainer.appendChild(li);
});

    } catch (error) {
        console.error("Erro ao carregar a missão de hoje:", error);
        listaContainer.innerHTML = `<li>Erro ao carregar a missão.</li>`;
    }
}


async function carregarHistorico() {
    const selectDisciplina = document.getElementById('filtro-historico-disciplina');
    selectDisciplina.innerHTML = '<option value="">Todas</option>';

    if (!planoDetalhesCache && state.planoAtivoId) {
        try {
            const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
            if (res.ok) {
                planoDetalhesCache = await res.json();
            }
        } catch (e) {
            console.error("Não foi possível carregar detalhes do plano para o filtro de histórico.", e);
        }
    }

    if (planoDetalhesCache && planoDetalhesCache.disciplinas) {
        const nomesDisciplinas = [...new Set(planoDetalhesCache.disciplinas.map(d => d.nome))];
        nomesDisciplinas.sort().forEach(nome => {
            const option = document.createElement('option');
            option.value = nome;
            option.textContent = nome;
            selectDisciplina.appendChild(option);
        });
    }

    const nomePlanoAtivo = document.getElementById('plano-ativo-display').textContent;
    const btnTextSpan = document.getElementById('hist-plano-ativo-btn-text');

    if (btnTextSpan) {
        btnTextSpan.textContent = nomePlanoAtivo && nomePlanoAtivo !== 'Nenhum plano ativo' ? nomePlanoAtivo : 'Ver Planos';
    }

    await aplicarFiltrosHistorico();
}

async function aplicarFiltrosHistorico() {
    const timelineContainer = document.getElementById('timeline-container');
    timelineContainer.innerHTML = '<p>Carregando histórico...</p>';

    const dataInicio = document.getElementById('filtro-historico-data-inicio').value;
    const dataFim = document.getElementById('filtro-historico-data-fim').value;
    const disciplina = document.getElementById('filtro-historico-disciplina').value;
    const termo = document.getElementById('filtro-historico-termo').value;

    const params = new URLSearchParams();
    if (dataInicio) params.append('data_inicio', dataInicio);
    if (dataFim) params.append('data_fim', dataFim);
    if (disciplina) params.append('disciplina', disciplina);
    if (termo) params.append('termo', termo);

    try {
        const res = await fetch(`/api/historico?${params.toString()}`);
        if (!res.ok) throw new Error('Falha ao carregar dados do histórico.');

        const data = await res.json();

        const resumo = data.resumo;
        document.getElementById('hist-resumo-tempo').textContent = resumo.tempo_estudo || '--h--min';
        document.getElementById('hist-resumo-desempenho').textContent = `${resumo.desempenho || '--'}%`;
        document.getElementById('hist-resumo-desempenho-details').innerHTML = `<span class="green">${resumo.acertos} Acertos</span> / <span class="red">${resumo.erros} Erros</span>`;
        document.getElementById('hist-resumo-progresso').textContent = `${resumo.progresso_edital || '--'}%`;
        document.getElementById('hist-resumo-progresso-details').innerHTML = `<span class="blue">${resumo.topicos_concluidos} Tópicos Concluídos`;

        const atividades = data.atividades;

        if (atividades.length === 0) {
            timelineContainer.innerHTML = '<p style="text-align:center; padding: 20px;">Nenhum registro encontrado para os filtros selecionados.</p>';
            return;
        }

        const atividadesAgrupadas = atividades.reduce((acc, atividade) => {
            const dataKey = atividade.data.split('T')[0];
            if (!acc[dataKey]) {
                acc[dataKey] = [];
            }
            acc[dataKey].push(atividade);
            return acc;
        }, {});

        timelineContainer.innerHTML = '';

        for (const dataKey in atividadesAgrupadas) {
            const grupo = atividadesAgrupadas[dataKey];
            const dataObj = new Date(dataKey + 'T00:00:00');
            const totalMinutosDia = grupo.reduce((sum, item) => sum + item.duracao_minutos, 0);

            const groupDiv = document.createElement('div');
            groupDiv.className = 'timeline-date-group';

            const mesesAbrev = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
            const diasSemanaAbrev = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

            let itemsHtml = '';
            grupo.sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime());

            grupo.forEach(item => {
                const desempenho = (item.acertos + item.erros > 0) ? Math.round((item.acertos / (item.acertos + item.erros)) * 100) : 0;
                const corDesempenho = getDesempenhoColor(desempenho);

                itemsHtml += `
                    <div class="timeline-item">
                        <div class="timeline-item-info">
                            <div class="disciplina">${item.disciplina}</div>
                            <div class="topico">${item.topico || 'Estudo geral'}</div>
                        </div>
                        <div class="timeline-item-stats">
                            <div class="stat"><i class="bi bi-clock"></i> ${item.duracao_minutos}min</div>
                            <div class="stat green">${item.acertos}</div>
                            <div class="stat red">${item.erros}</div>
                            <div class="stat"><span class="desempenho-badge-hist" style="background-color:${corDesempenho};">${desempenho}%</span></div>
                        </div>
                        <div class="timeline-item-tag">${item.tipo_estudo || 'TEORIA'}</div>
                        <div class="timeline-item-actions">
                            <button onclick="removerEntradaHistorico('${item.id}')" title="Remover Registro"><i class="bi bi-trash"></i></button>
                        </div>
                    </div>
                `;
            });

            groupDiv.innerHTML = `
                <div class="timeline-date-header">
                    <div class="date-day">${String(dataObj.getDate()).padStart(2, '0')}</div>
                    <div class="date-month-year">${mesesAbrev[dataObj.getMonth()]}/${String(dataObj.getFullYear()).slice(2)} ${diasSemanaAbrev[dataObj.getDay()]}</div>
                </div>
                <div class="timeline-content">
                    <p class="timeline-total-time"><i class="bi bi-stopwatch"></i> ${Math.floor(totalMinutosDia / 60)}h${totalMinutosDia % 60}min de estudo</p>
                    ${itemsHtml}
                </div>
            `;
            timelineContainer.appendChild(groupDiv);
        }

    } catch (error) {
        console.error('Erro ao aplicar filtros de histórico:', error);
        timelineContainer.innerHTML = '<p style="color: #dc3545; text-align:center;">Erro ao carregar o histórico.</p>';
    }
}


async function removerEntradaHistorico(logId) {
    mostrarConfirmacao(
        'Tem certeza de que deseja remover este registro de estudo permanentemente?',
        async () => {
            try {
                const res = await fetch(`/api/historico/remover/${logId}`, {
                    method: 'DELETE'
                });

                if (!res.ok) {
                    const errorText = await res.text();
                    throw new Error(`Falha no servidor: ${errorText}`);
                }

                await aplicarFiltrosHistorico();
                carregarTudo();

            } catch (error) {
                console.error('Erro ao remover entrada do histórico:', error);
                alert(`Não foi possível remover o registro.`);
            }
        }
    );
}


async function login() {
    const usuarioInput = document.getElementById("usuario").value;
    const senhaInput = document.getElementById("senha").value;
    try {
        const response = await fetch('/api/users');
        if (!response.ok) {
            alert('Erro ao comunicar com o servidor.');
            return;
        }
        const users = await response.json();
        const user = users.find(u => u.username === usuarioInput && u.password === senhaInput);

        if (user) {
            document.getElementById('login-container').style.display = 'none';
            document.getElementById('app-container').style.display = 'block';
            await carregarPlanoAtivo();
            mostrarTela('painel');
        } else {
            alert("Utilizador ou senha inválido.");
        }
    } catch (error) {
        console.error('Erro no login:', error);
        alert('Ocorreu um erro. Verifique o console.');
    }
}

function carregarTudo() {
    carregarDadosDoPainel();
    carregarPainelDisciplinas();
    carregarConstanciaEstudos();
    carregarMetasDaSemana();
    carregarMissaoDeHoje();
    carregarUltimasAtividades();
}

async function carregarConstanciaEstudos() {
    const container = document.getElementById("constancia-container");
    if (!container) {
        console.error('Elemento #constancia-container não encontrado.');
        return;
    }
    container.innerHTML = '<p class="constancia-info">Carregando dados de constância...</p>';

    try {
        const response = await fetch('/api/constancia');
        if (!response.ok) throw new Error('Falha ao buscar dados de constância.');

        const dados = await response.json();

        container.innerHTML = '';

        const info = document.createElement("p");
        info.className = "constancia-info";
        info.innerHTML = `Você está há <strong>${dados.streak_atual}</strong> dias sem falhar! Seu recorde é de <strong>${dados.streak_recorde}</strong> dias.`;
        container.appendChild(info);

        const grid = document.createElement("div");
        grid.className = "constancia-dias-grid";

        const diasParaExibir = dados.dias.slice(-90);

        diasParaExibir.forEach(d => {
            const diaEl = document.createElement("div");
            diaEl.classList.add("constancia-dia");

            if (d.studied) {
                diaEl.classList.add("dia-sucesso");
                diaEl.innerHTML = '✔';
            } else {
                diaEl.classList.add("dia-falha");
                diaEl.innerHTML = '✘';
            }

            const tooltip = document.createElement("span");
            tooltip.className = "tooltip-text";
            const dataObj = new Date(d.date + 'T00:00:00');
            tooltip.textContent = dataObj.toLocaleDateString('pt-BR');
            diaEl.appendChild(tooltip);

            grid.appendChild(diaEl);
        });

        container.appendChild(grid);

    } catch (error) {
        console.error("Erro ao carregar constância de estudos:", error);
        container.innerHTML = "<p class='constancia-info' style='color:#e74c3c;'>Erro ao carregar dados de constância.</p>";
    }
}
let disciplinaOriginalNome = '';

async function abrirModalEditarDisciplina(disciplinaNome) {
    disciplinaOriginalNome = disciplinaNome;
    const modal = document.getElementById('modal-editar-disciplina');
    const nomeInput = document.getElementById('edit-disciplina-nome');
    const listaTopicosUl = document.getElementById('edit-topicos-list');
    const addTopicoInput = document.getElementById('add-topico-input');
    const addTopicoBtn = document.getElementById('add-topico-btn');
    const searchTopicoInput = document.getElementById('search-topico-input');

    document.getElementById('modal-editar-titulo').textContent = `Editar: ${disciplinaNome}`;
    nomeInput.value = disciplinaNome;
    searchTopicoInput.value = '';

    if (!planoDetalhesCache || !planoDetalhesCache.disciplinas) {
        try {
            const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
            if (!res.ok) throw new Error('Falha ao carregar detalhes do plano para edição de disciplina.');
            planoDetalhesCache = await res.json();
        } catch (e) {
            console.error("Erro ao carregar planoDetalhesCache para edição de disciplina:", e);
            alert("Erro ao carregar dados da disciplina para edição.");
            return;
        }
    }


    const disciplinaData = planoDetalhesCache.disciplinas.find(d => d.nome === disciplinaNome);
    listaTopicosUl.innerHTML = '';

    if (!disciplinaData) {
        alert("Disciplina não encontrada para edição.");
        return;
    }

    disciplinaData.topicos.forEach(topico => {
        const topicoNomeDisplay = typeof topico === 'object' && topico !== null && topico.nome ?
            topico.nome : topico;
        const li = document.createElement('li');
        li.innerHTML = `
        <span class="topic-text">${topicoNomeDisplay}</span>
        <div class="topic-actions">
            <button onclick="editarTopicoInline(this)" title="Editar Tópico"><i class="bi bi-pencil"></i></button>
            <button onclick="confirmarRemocaoTopico(this)" title="Remover Tópico"><i class="bi bi-trash"></i></button>
        </div>
    `;
        listaTopicosUl.appendChild(li);
    });

    addTopicoBtn.onclick = () => {
        const novoTopicoTexto = addTopicoInput.value.trim();
        if (novoTopicoTexto) {
            const li = document.createElement('li');
            li.innerHTML = `
                <span class="topic-text">${novoTopicoTexto}</span>
                <div class="topic-actions">
                    <button onclick="editarTopicoInline(this)" title="Editar Tópico"><i class="bi bi-pencil"></i></button>
                    <button onclick="confirmarRemocaoTopico(this)" title="Remover Tópico"><i class="bi bi-trash"></i></button>
                </div>
            `;
            listaTopicosUl.appendChild(li);
            addTopicoInput.value = '';
            addTopicoInput.focus();
        }
    };
    addTopicoInput.onkeyup = (event) => {
        if (event.key === 'Enter') {
            addTopicoBtn.click();
        }
    };

    searchTopicoInput.onkeyup = () => {
        const filtro = searchTopicoInput.value.toLowerCase().trim();
        const topicos = listaTopicosUl.querySelectorAll('li');

        topicos.forEach(li => {
            const textoTopico = li.querySelector('.topic-text').textContent.toLowerCase();
            if (textoTopico.includes(filtro)) {
                li.style.display = 'flex';
            } else {
                li.style.display = 'none';
            }
        });
    };

    modal.style.display = 'flex';
}

function mostrarConfirmacao(mensagem, onConfirmCallback) {
    const modal = document.getElementById('modal-confirmacao');
    const messageEl = document.getElementById('confirm-message');
    const btnConfirmar = document.getElementById('btn-confirmar-acao');
    const btnCancelar = document.getElementById('btn-cancelar-confirmacao');

    messageEl.textContent = mensagem;

    btnConfirmar.classList.add('btn-danger');

    modal.style.display = 'flex';

    btnConfirmar.onclick = () => {
        onConfirmCallback();
        fecharModalConfirmacao();
    };

    btnCancelar.onclick = () => {
        fecharModalConfirmacao();
    };
}

function fecharModalConfirmacao() {
    document.getElementById('modal-confirmacao').style.display = 'none';
    document.getElementById('btn-confirmar-acao').onclick = null;
}

function confirmarRemocaoTopico(botaoLixeira) {
    const itemParaRemover = botaoLixeira.closest('li');
    mostrarConfirmacao(
        'Tem certeza que deseja remover este tópico?',
        () => {
            itemParaRemover.remove();
        }
    );
}

function editarTopicoInline(editButton) {
    const li = editButton.closest('li');
    const span = li.querySelector('.topic-text');
    if (!span) return;

    const currentText = span.textContent;

    const input = document.createElement('input');
    input.type = 'text';
    input.value = currentText;
    input.className = 'topic-edit-input';

    li.replaceChild(input, span);
    input.focus();
    input.select();

    input.addEventListener('blur', () => salvarEdicaoTopico(input));
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            input.blur();
        } else if (event.key === 'Escape') {
            const originalSpan = document.createElement('span');
            originalSpan.className = 'topic-text';
            originalSpan.textContent = currentText;
            li.replaceChild(originalSpan, input);
        }
    });
}

function salvarEdicaoTopico(input) {
    const newText = input.value.trim();
    const li = input.closest('li');

    if (!newText) {
        li.remove();
        return;
    }

    const newSpan = document.createElement('span');
    newSpan.className = 'topic-text';
    newSpan.textContent = newText;

    li.replaceChild(newSpan, input);
}

function fecharModalEditarDisciplina() {
    document.getElementById('modal-editar-disciplina').style.display = 'none';
}

async function salvarAlteracoesDisciplina() {
    const novoNome = document.getElementById('edit-disciplina-nome').value.trim();
    const listaTopicosUl = document.getElementById('edit-topicos-list');
    const novosTopicos = Array.from(listaTopicosUl.querySelectorAll('li span.topic-text')).map(span => span.textContent);

    if (!novoNome) {
        alert('O nome da disciplina não pode ficar em branco.');
        return;
    }

    const dados = {
        planoId: state.planoAtivoId,
        nomeOriginal: disciplinaOriginalNome,
        novoNome: novoNome,
        novosTopicos: novosTopicos
    };

    try {
        const res = await fetch('/api/disciplinas/editar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(dados),
        });

        if (res.ok) {
            alert('Disciplina atualizada com sucesso!');
            fecharModalEditarDisciplina();
            planoDetalhesCache = null;
            carregarTelaDisciplinas();
            carregarTudo();
        } else {
            throw new Error('Falha ao salvar as alterações.');
        }
    } catch (error) {
        console.error('Erro ao salvar disciplina:', error);
        alert('Não foi possível salvar as alterações. Tente novamente.');
    }
}

async function carregarDadosDoPainel() {
    if (!state.planoAtivoId) {
        document.getElementById('dashboard-tempo').textContent = '--h--min';
        document.getElementById('dashboard-tempo-detalhes').textContent = '-- dias estudados / -- dias inativos';
        document.getElementById('dashboard-desempenho').innerHTML = `--<span style="font-size: 18px;">%</span>`;
        document.getElementById('dashboard-acertos-erros').innerHTML = `<span class="green">-- Acertos</span> / <span class="red">-- Erros</span>`;
        document.getElementById('dashboard-constancia').textContent = '--%';
        document.getElementById('dashboard-constancia-detalhes').textContent = '-- dias estudados / -- dias inativos';
        document.getElementById('dashboard-progresso').innerHTML = `--<span style="font-size: 18px;">%</span>`;
        document.getElementById('dashboard-topicos').textContent = `-- Tópicos Concluidos`;
        return;
    }
    try {
        const dados = await (await fetch(`/api/dashboard?t=${new Date().getTime()}`)).json();
        document.getElementById('dashboard-tempo').textContent = dados.tempoTotal;
        document.getElementById('dashboard-tempo-detalhes').textContent = 'Média diária (exemplo)';
        document.getElementById('dashboard-desempenho').innerHTML = `${dados.desempenho}<span style="font-size: 18px;">%</span>`;
        document.getElementById('dashboard-acertos-erros').innerHTML = `<span class="green">${dados.acertos} Acertos</span> / <span class="red">${dados.erros} Erros</span>`;

        try {
            const constanciaRes = await fetch('/api/constancia');
            const c = await constanciaRes.json();
            document.getElementById('dashboard-constancia').textContent = `${c.constancia_percentual}%`;
            document.getElementById('dashboard-constancia-detalhes').textContent = `${c.dias_estudados} dias estudados / ${c.dias_inativos} dias inativos`;
        } catch (e) {
            console.error("Erro ao carregar constância:", e);
            document.getElementById('dashboard-constancia').textContent = '--%';
            document.getElementById('dashboard-constancia-detalhes').textContent = '-- dias estudados / -- dias inativos';
        }

        document.getElementById('dashboard-progresso').innerHTML = `${dados.progressoEdital}<span style="font-size: 18px;">%</span>`;
        document.getElementById('dashboard-topicos').textContent = `${dados.topicosConcluidos} Tópicos Concluidos`;
    } catch (error) {
        console.error('Erro ao carregar dados do painel:', error);
    }
}

async function carregarPainelDisciplinas() {
    const container = document.getElementById('painel-disciplinas-body');
    if (!state.planoAtivoId) {
        container.innerHTML = `<tr><td colspan="5" style="text-align:center;">Nenhum plano ativo.</td></tr>`;
        return;
    }
    container.innerHTML = "<tr><td colspan='5' style='text-align:center;'>Carregando...</td></tr>";
    try {
        const resposta = await fetch(`/api/plano/resumo-disciplinas?t=${new Date().getTime()}`);
        const dados = await resposta.json();

        if (!Array.isArray(dados) || dados.length === 0) {
            container.innerHTML = "<tr><td colspan='5' style='text-align:center;'>Nenhuma disciplina encontrada para este plano.</td></td></tr>";
            return;
        }

        container.innerHTML = "";
        dados.forEach(item => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td><a href="#" onclick="event.preventDefault(); mostrarDetalhesDisciplina('${item.nome}')">${item.nome}</a></td>
                <td>${item.tempo_estudado}</td>
                <td>${item.acertos}</td>
                <td>${item.erros}</td>
                <td>${item.desempenho}%</td>
            `;
            container.appendChild(tr);
        });
    } catch (erro) {
        console.error("Erro ao carregar painel de disciplinas:", erro);
        container.innerHTML = "<tr><td colspan='5' style='text-align:center;'>Erro ao carregar dados.</td></tr>";
    }
}

async function removerPlano(planoId) {
    mostrarConfirmacao(
        'Tem certeza que deseja remover este plano? Todo o progresso associado a ele será perdido. Esta ação não pode ser desfeita.',
        async () => {
            try {
                const res = await fetch(`/api/planos/remover/${planoId}`, {
                    method: 'DELETE',
                });

                if (res.ok) {
                    alert('Plano removido com sucesso!');
                    await carregarPlanoAtivo();
                    await carregarMeusPlanos();
                    planoDetalhesCache = null;
                    carregarTudo();
                } else {
                    const erro = await res.json();
                    alert(`Erro ao remover o plano: ${erro.error || 'Erro desconhecido'}`);
                }
            } catch (error) {
                console.error('Erro na comunicação para remover plano:', error);
                alert('Ocorreu um erro de comunicação. Tente novamente.');
            }
        }
    );
}

async function carregarMeusPlanos() {
    const container = document.getElementById('meus-planos-container');
    try {
        const response = await fetch(`/api/planos?t=${new Date().getTime()}`);
        const planos = await response.json();

        container.querySelectorAll('.plano-card:not(.add-new)').forEach(card => card.remove());

        planos.forEach(plano => {
            const isAtivo = state.planoAtivoId === plano.id;
            const card = document.createElement('div');
            card.className = 'plano-card';

            card.innerHTML = `
                ${isAtivo ? '<div class="ativo-tag">ATIVO</div>' : ''}
                <img src="${plano.imagem_url || 'https://via.placeholder.com/60'}" alt="Logo do Plano">
                <h3>${plano.nome}</h3>
                <p><strong>Cargos:</strong> ${plano.cargos}</p>
                <p><strong>Disciplinas:</strong> ${plano.disciplinas_count} | <strong>Tópicos:</strong> ${plano.topicos_count}</p>
                <p><strong>Data da Prova:</strong> ${plano.data_prova}</p>
                
                <div class="plano-actions-container">
                    ${!isAtivo ? `<button class="ativar-btn" onclick="event.stopPropagation(); ativarPlano('${plano.id}')">Ativar Plano</button>` : ''}
                    <button class="remover-plano-btn" onclick="event.stopPropagation(); removerPlano('${plano.id}')">Remover</button>
                </div>
            `;
            container.insertBefore(card, container.querySelector('.add-new'));
        });
    } catch (error) {
        console.error('Erro ao carregar meus planos:', error);
    }
}

async function adicionarPlano(planoId) {
    try {
        await fetch('/api/planos/adicionar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                plano_id: planoId
            }),
        });
        alert('Plano adicionado com sucesso!');
        mostrarTela('planos');
    } catch (error) {
        console.error('Erro ao adicionar plano:', error);
        alert('Não foi possível adicionar o plano.');
    }
}

async function ativarPlano(planoId) {
    try {
        await fetch('/api/planos/ativar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                plano_id: planoId
            }),
        });
        alert('Plano ativado com sucesso!');
        await carregarPlanoAtivo();
        carregarMeusPlanos();
        mostrarTela('painel');
    } catch (error) {
        console.error('Erro ao ativar plano:', error);
    }
}

async function carregarPlanoAtivo() {
    const display = document.getElementById('plano-ativo-display');
    try {
        const response = await fetch(`/api/planos/ativo?t=${new Date().getTime()}`);
        if (!response.ok) {
            display.textContent = 'Nenhum plano ativo';
            state.planoAtivoId = null;
            return;
        }
        const plano = await response.json();
        display.textContent = plano.nome;
        state.planoAtivoId = plano.id;
    } catch (error) {
        console.error('Erro ao carregar plano ativo:', error);
        display.textContent = 'Nenhum plano ativo';
        state.planoAtivoId = null;
    }
}

async function abrirModalEstudo(options = {}) {
    document.getElementById("modal-estudo").style.display = "flex";
    document.getElementById('input-estudo-tipo').value = options.tipoEstudo || 'TEORIA';
    let disciplinaInput = document.getElementById('input-estudo-disciplina');
    let topicoInput = document.getElementById('input-estudo-topico');

    const btnHoje = document.getElementById('btn-date-hoje');
    const btnOntem = document.getElementById('btn-date-ontem');
    const btnOutro = document.getElementById('btn-date-outro');
    const dateInput = document.getElementById('input-estudo-data');
    const hoje = new Date();
    const ontem = new Date();
    ontem.setDate(hoje.getDate() - 1);
    const formataData = (data) => data.toISOString().split('T')[0];
    dateInput.value = formataData(hoje);
    dateInput.classList.add('date-input-hidden');
    btnHoje.classList.add('active');
    btnOntem.classList.remove('active');
    btnOutro.classList.remove('active');
    const setActiveBtn = (btnAtivo) => {
        [btnHoje, btnOntem, btnOutro].forEach(btn => btn.classList.remove('active'));
        btnAtivo.classList.add('active');
    };
    btnHoje.onclick = () => { setActiveBtn(btnHoje); dateInput.value = formataData(hoje); dateInput.classList.add('date-input-hidden'); };
    btnOntem.onclick = () => { setActiveBtn(btnOntem); dateInput.value = formataData(ontem); dateInput.classList.add('date-input-hidden'); };
    btnOutro.onclick = () => { setActiveBtn(btnOutro); dateInput.classList.remove('date-input-hidden'); };

    disciplinaInput.value = options.disciplina || '';
    topicoInput.value = options.topico || '';
    document.getElementById('input-duracao').value = options.minutes || '';
    document.getElementById('input-acertos').value = '0';
    document.getElementById('input-erros').value = '0';
    topicoInput.disabled = true;
    topicoInput.placeholder = 'Selecione uma disciplina primeiro...';
    setupAutocomplete(topicoInput, []);
    if (!state.planoAtivoId) {
        disciplinaInput.placeholder = 'Nenhum plano ativo';
        disciplinaInput.disabled = true;
        return;
    } else {
        disciplinaInput.disabled = false;
    }
    try {
        if (!planoDetalhesCache) {
            const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
            if (!res.ok) throw new Error('Falha ao carregar detalhes do plano.');
            planoDetalhesCache = await res.json();
        }
        const nomesDisciplinas = planoDetalhesCache.disciplinas.map(d => d.nome).filter(Boolean);
        disciplinaInput = setupAutocomplete(disciplinaInput, nomesDisciplinas, (disciplinaSelecionada) => {
            topicoInput = atualizarTopicosEstudo(disciplinaSelecionada);
        }, true);
        if (options.disciplina) {
            topicoInput = atualizarTopicosEstudo(options.disciplina, options.topico || '');
        }
    } catch (error) {
        console.error("Erro ao carregar disciplinas para o modal:", error);
        disciplinaInput.placeholder = 'Erro ao carregar disciplinas';
        disciplinaInput.disabled = true;
    }
}

function atualizarTopicosEstudo(disciplinaNome, initialTopicValue = '') {
    let topicoInput = document.getElementById('input-estudo-topico');
    topicoInput.value = '';

    if (disciplinaNome && planoDetalhesCache) {
        const disciplinaData = planoDetalhesCache.disciplinas.find(d => d.nome === disciplinaNome);
        if (disciplinaData && disciplinaData.topicos) {
            topicoInput.disabled = false;
            topicoInput.placeholder = 'Digite para buscar o tópico...';

            const nomesTopicos = disciplinaData.topicos.map(t => typeof t === 'object' && t !== null ? t.nome : t).filter(Boolean);

            topicoInput = setupAutocomplete(topicoInput, nomesTopicos, null, true);

            if (initialTopicValue) {
                topicoInput.value = initialTopicValue;
            }

        } else {
            topicoInput.disabled = true;
            topicoInput.placeholder = 'Selecione uma disciplina primeiro...';
            topicoInput = setupAutocomplete(topicoInput, []);
        }
    } else {
        topicoInput.disabled = true;
        topicoInput.placeholder = 'Selecione uma disciplina primeiro...';
        topicoInput = setupAutocomplete(topicoInput, []);
    }
    return topicoInput;
}

function atualizarTopicosPlanejamento(disciplinaNome) {
    let topicoInput = document.getElementById('input-planejamento-topico');
    topicoInput.value = '';

    if (disciplinaNome && planoDetalhesCache) {
        const disciplinaData = planoDetalhesCache.disciplinas.find(d => d.nome === disciplinaNome);

        if (disciplinaData && disciplinaData.topicos) {
            topicoInput.disabled = false;
            topicoInput.placeholder = 'Digite para buscar o tópico...';

            const nomesTopicos = disciplinaData.topicos.map(t => typeof t === 'object' && t !== null ? t.nome : t).filter(Boolean);

            topicoInput = setupAutocomplete(topicoInput, nomesTopicos, null, true);
        }
    } else {
        topicoInput.disabled = true;
        topicoInput.placeholder = 'Selecione uma disciplina primeiro...';
        topicoInput = setupAutocomplete(topicoInput, []);
    }
}

function setupAutocomplete(inp, arr, onSelectCallback, showAllOnFocus = false) {
    let currentFocus;

    const existingList = document.getElementById(inp.id + "autocomplete-list");
    if (existingList) {
        existingList.parentNode.removeChild(existingList);
    }

    const newInp = inp.cloneNode(true);
    inp.parentNode.replaceChild(newInp, inp);
    inp = newInp;

    closeAllLists();

    inp.addEventListener("input", function(e) {
        let a, b, val = this.value;
        closeAllLists();
        if (!val && !showAllOnFocus) {
            return false;
        }
        currentFocus = -1;
        a = document.createElement("DIV");
        a.setAttribute("id", this.id + "autocomplete-list");
        a.setAttribute("class", "autocomplete-items");
        this.parentNode.appendChild(a);

        let itemsToShow = arr.filter(item => item.toUpperCase().includes(val.toUpperCase()));

        if ((this.id === 'input-estudo-disciplina' || showAllOnFocus) && val === '') {
            itemsToShow = arr;
        }

        const maxResults = 100;
        itemsToShow = itemsToShow.slice(0, maxResults);

        itemsToShow.forEach(item => {
            const displayItem = item.replace(new RegExp(val, "gi"), function(x) {
                return "<strong>" + x + "</strong>";
            });
            b = document.createElement("DIV");
            b.innerHTML = displayItem;
            b.innerHTML += "<input type='hidden' value='" + item + "'>";
            b.addEventListener("click", function(e) {
                inp.value = this.getElementsByTagName("input")[0].value;
                closeAllLists();
                if (onSelectCallback) {
                    onSelectCallback(inp.value);
                }
            });
            a.appendChild(b);
        });
    });

    inp.addEventListener("keydown", function(e) {
        let x = document.getElementById(this.id + "autocomplete-list");
        if (x) x = x.getElementsByTagName("div");
        if (e.keyCode == 40) {
            currentFocus++;
            addActive(x);
        } else if (e.keyCode == 38) {
            currentFocus--;
            addActive(x);
        } else if (e.keyCode == 13) {
            e.preventDefault();
            if (currentFocus > -1) {
                if (x) x[currentFocus].click();
            } else {
                if (onSelectCallback) {
                    onSelectCallback(this.value);
                }
            }
        }
    });

    function addActive(x) {
        if (!x) return false;
        removeActive(x);
        if (currentFocus >= x.length) currentFocus = 0;
        if (currentFocus < 0) currentFocus = (x.length - 1);
        x[currentFocus].classList.add("autocomplete-active");
        x[currentFocus].scrollIntoView({
            behavior: 'smooth',
            block: 'nearest'
        });
    }

    function removeActive(x) {
        for (let i = 0; i < x.length; i++) {
            x[i].classList.remove("autocomplete-active");
        }
    }

    inp.addEventListener("focus", function() {
        activeAutocompleteInput = this;
        if (this.value === '' && (this.id === 'input-estudo-disciplina' || showAllOnFocus)) {
            this.dispatchEvent(new Event('input'));
        }
    });

    return inp;
}

function closeAllLists() {
    const x = document.getElementsByClassName("autocomplete-items");
    Array.from(x).forEach(item => {
        if (item.parentNode) {
            item.parentNode.removeChild(item);
        }
    });
}

function fecharModalEstudo() {
    document.getElementById("modal-estudo").style.display = "none";
}

async function registrarEstudo() {
    const disciplina = document.getElementById("input-estudo-disciplina").value;
    const topico = document.getElementById("input-estudo-topico").value;
    const duracao = parseInt(document.getElementById("input-duracao").value);
    const acertos = parseInt(document.getElementById("input-acertos").value);
    const erros = parseInt(document.getElementById("input-erros").value);
    const dataSelecionada = document.getElementById('input-estudo-data').value;
    const tipoEstudo = document.getElementById('input-estudo-tipo').value; // Pega o tipo de estudo

    if (!disciplina) {
        alert("Por favor, selecione uma disciplina.");
        return;
    }
    if (!dataSelecionada) {
        alert("Por favor, selecione uma data para o registro.");
        return;
    }

    const estudo = {
        disciplina: disciplina,
        duracao_minutos: isNaN(duracao) ? 0 : duracao,
        acertos: acertos,
        erros: erros,
        topico_nome: topico,
        data_selecionada: dataSelecionada,
        tipo_estudo: tipoEstudo // Dado adicionado ao payload
    };

    try {
        const res = await fetch("/api/registrar-estudo", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(estudo)
        });

        if (res.ok) {
            alert("Estudo registrado com sucesso!");
            fecharModalEstudo();
            mostrarTela("painel");
        } else {
            alert("Erro ao registrar estudo.");
        }
    } catch (e) {
        console.error("Erro ao registrar estudo:", e);
        alert("Erro na comunicação com servidor.");
    }
}

async function mostrarDetalhesDisciplina(nomeDisciplina) {
    mostrarTela('disciplina-detalhes');
    const listaTopicos = document.getElementById('detalhes-topicos-lista');
    listaTopicos.innerHTML = '<p style="text-align:center;">Carregando detalhes...</p>';

    if (!planoDetalhesCache || !planoDetalhesCache.disciplinas) {
        try {
            const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
            if (!res.ok) throw new Error('Falha ao recarregar detalhes do plano.');
            planoDetalhesCache = await res.json();
        } catch (e) {
            console.error("Erro ao recarregar planoDetalhesCache em mostrarDetalhesDisciplina:", e);
            listaTopicos.innerHTML = `<li style="text-align:center; color: #e74c3c;">Erro ao carregar os tópicos.</li>`;
            return;
        }
    }

    try {
        const res = await fetch(`/api/disciplina/detalhes/${state.planoAtivoId}/${encodeURIComponent(nomeDisciplina)}`);
        if (!res.ok) throw new Error('Falha ao buscar detalhes da disciplina.');
        const data = await res.json();

        document.getElementById('detalhes-disciplina-nome').textContent = data.nome;
        document.getElementById('detalhes-progresso').textContent = `${data.progresso.percentual}%`;
        document.getElementById('detalhes-topicos').textContent = `${data.progresso.concluidos_count}/${data.progresso.total_topicos} Tópicos Concluídos`;
        document.getElementById('detalhes-tempo').textContent = data.stats.tempoTotal;
        document.getElementById('detalhes-desempenho').textContent = `${data.stats.desempenho}%`;
        document.getElementById('detalhes-acertos-erros').textContent = `${data.stats.acertos} Acertos / ${data.stats.erros} Erros`;

        listaTopicos.innerHTML = '';
        if (data.topicos.length === 0) {
            listaTopicos.innerHTML = '<li>Nenhum tópico encontrado para esta disciplina.</li>';
            return;
        }

        data.topicos.forEach((topicoObj, index) => {
            const li = document.createElement('li');
            const isChecked = data.progresso.concluidos_indices.includes(index);
            const stats = topicoObj.stats;

            const corDesempenho = getDesempenhoColor(stats.desempenho);

            li.innerHTML = `
                <input type="checkbox" id="topico-${index}" ${isChecked ? 'checked' : ''}
                       onclick="salvarProgressoTopico(this, '${data.nome}', ${index})">
                <label for="topico-${index}" class="topic-label">${topicoObj.nome}</label>
                
                <div class="topic-stats">
                    <div class="topic-stat-item" title="Total de Questões">
                        <i class="bi bi-card-checklist"></i> ${stats.total_questoes}
                    </div>
                    <div class="topic-stat-item" title="Acertos">
                        <i class="bi bi-check-circle icon-acerto"></i> ${stats.acertos}
                    </div>
                    <div class="topic-stat-item" title="Erros">
                        <i class="bi bi-x-circle icon-erro"></i> ${stats.erros}
                    </div>
                    <div class="topic-stat-item" title="Desempenho">
                        <span class="desempenho-badge" style="background-color: ${corDesempenho};">${stats.desempenho}%</span>
                    </div>
                </div>
            `;
            listaTopicos.appendChild(li);
        });

    } catch (error) {
        console.error(error);
        listaTopicos.innerHTML = `<li style="text-align:center;">Erro ao carregar os tópicos.</li>`;
    }
}

async function salvarProgressoTopico(checkbox, nomeDisciplina, topicoIndex) {
    const isConcluido = checkbox.checked;
    try {
        const res = await fetch('/api/disciplina/progresso', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                planoId: state.planoAtivoId,
                disciplinaNome: nomeDisciplina,
                topicoIndex: topicoIndex,
                isConcluido: isConcluido
            }),
        });
        if (!res.ok) throw new Error('Falha ao salvar progresso.');

        const detalhesDisciplinaTela = document.getElementById('disciplina-detalhes');
        if (detalhesDisciplinaTela.classList.contains('ativo')) {
            const statsRes = await fetch(`/api/disciplina/detalhes/${state.planoAtivoId}/${encodeURIComponent(nomeDisciplina)}`);
            const data = await statsRes.json();
            document.getElementById('detalhes-progresso').textContent = `${data.progresso.percentual}%`;
            document.getElementById('detalhes-topicos').textContent = `${data.progresso.concluidos_count}/${data.progresso.total_topicos} Tópicos Concluídos`;
        }

        carregarDadosDoPainel();

        carregarEditalVerticalizado();

    } catch (error) {
        console.error('Erro ao salvar progresso:', error);
        alert('Não foi possível salvar a alteração. Tente novamente.');
        checkbox.checked = !isConcluido;
    }
}

function abrirModalMetas() {
    document.getElementById("modal-metas").style.display = "flex";
    carregarMetasAtuaisNoModal();
}

function fecharModalMetas() {
    document.getElementById("modal-metas").style.display = "none";
    document.getElementById('input-meta-horas').value = '';
    document.getElementById('input-meta-minutos').value = '';
    document.getElementById('input-meta-questoes').value = '';
}

async function carregarMetasAtuaisNoModal() {
    try {
        const response = await fetch('/api/metas_semanais_globais');
        if (!response.ok) throw new Error('Falha ao buscar metas atuais.');
        const metas = await response.json();

        const totalMinutos = metas.meta_tempo_minutos || 0;
        document.getElementById('input-meta-horas').value = Math.floor(totalMinutos / 60);
        document.getElementById('input-meta-minutos').value = totalMinutos % 60;
        document.getElementById('input-meta-questoes').value = metas.meta_questoes || 0;

    } catch (error) {
        console.error('Erro ao carregar metas atuais para o modal:', error);
    }
}

async function salvarMetasGlobais() {
    const horas = parseInt(document.getElementById('input-meta-horas').value) || 0;
    const minutos = parseInt(document.getElementById('input-meta-minutos').value) || 0;
    const questoes = parseInt(document.getElementById('input-meta-questoes').value) || 0;

    const totalMinutos = (horas * 60) + minutos;

    if (totalMinutos < 0 || questoes < 0) {
        alert('As metas não podem ser negativas.');
        return;
    }

    const metaData = {
        meta_tempo_minutos: totalMinutos,
        meta_questoes: questoes
    };

    try {
        const res = await fetch('/api/metas_semanais_globais', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(metaData)
        });
        if (res.ok) {
            alert('Metas salvas com sucesso!');
            fecharModalMetas();
            carregarMetasDaSemana();
        } else {
            alert('Erro ao salvar metas.');
        }
    } catch (error) {
        console.error('Erro ao salvar metas:', error);
        alert('Erro na comunicação com o servidor.');
    }
}

async function carregarMetasDaSemana() {
    const containerMetas = document.getElementById('lista-metas-semana');
    containerMetas.innerHTML = '<p class="no-metas">Carregando metas...</p>';
    try {
        const response = await fetch(`/api/metas_semanais_globais?t=${new Date().getTime()}`);
        const metas = await response.json();

        containerMetas.innerHTML = '';

        let hasAnyMetaDefined = false;

        const metaTempoMinutos = metas.meta_tempo_minutos || 0;
        const progressoTempoMinutos = metas.progresso_tempo_minutos || 0;

        if (metaTempoMinutos > 0) {
            hasAnyMetaDefined = true;
            const horasEstudadas = Math.floor(progressoTempoMinutos / 60);
            const minutosEstudados = progressoTempoMinutos % 60;
            const horasMeta = Math.floor(metaTempoMinutos / 60);
            const minutosMeta = metaTempoMinutos % 60;

            const progressoFormatado = `${horasEstudadas}h${minutosEstudados < 10 ? '0' : ''}${minutosEstudados}min`;
            const metaFormatada = `${horasMeta}h${minutosMeta < 10 ? '0' : ''}${minutosMeta}min`;
            const progressoTextoTempo = `${progressoFormatado}/${metaFormatada}`;
            const percentualTempo = metaTempoMinutos > 0 ? Math.min(100, Math.round((progressoTempoMinutos / metaTempoMinutos) * 100)) : 0;


            const metaItemTempo = document.createElement('div');
            metaItemTempo.className = 'meta-item';
            metaItemTempo.innerHTML = `
                <div class="meta-progress-container">
                    <div class="meta-text">${progressoTextoTempo}</div>
                    <div class="meta-progress-bar" data-percent="${percentualTempo}">
                        <div class="meta-progress-fill" style="width: ${percentualTempo}%; background-color: #2ecc71;">
                            <span class="meta-progress-percent">${percentualTempo}%</span>
                        </div>
                    </div>
                </div>
                <div class="meta-type">Horas de Estudo</div>
            `;
            containerMetas.appendChild(metaItemTempo);
        }

        const metaQuestoes = metas.meta_questoes || 0;
        const progressoQuestoes = metas.progresso_questoes || 0;

        if (metaQuestoes > 0) {
            hasAnyMetaDefined = true;
            const progressoTextoQuestoes = `${progressoQuestoes}/${metaQuestoes}`;
            const percentualQuestoes = metaQuestoes > 0 ? Math.min(100, Math.round((progressoQuestoes / metaQuestoes) * 100)) : 0;

            const metaItemQuestoes = document.createElement('div');
            metaItemQuestoes.className = 'meta-item';
            metaItemQuestoes.innerHTML = `
                <div class="meta-progress-container">
                    <div class="meta-text">${progressoTextoQuestoes}</div>
                    <div class="meta-progress-bar" data-percent="${percentualQuestoes}">
                        <div class="meta-progress-fill" style="width: ${percentualQuestoes}%; background-color: #9b59b6;">
                            <span class="meta-progress-percent">${percentualQuestoes}%</span>
                        </div>
                    </div>
                </div>
                <div class="meta-type">Questões</div>
            `;
            containerMetas.appendChild(metaItemQuestoes);
        }

        if (!hasAnyMetaDefined) {
            containerMetas.innerHTML = '<p class="no-metas">Nenhuma meta definida para esta semana.</p>';
        }

    } catch (error) {
        console.error('Erro ao carregar metas da semana:', error);
        containerMetas.innerHTML = '<p class="no-metas">Erro ao carregar metas.</p>';
    }
}

function abrirModalRevisao() {
    document.getElementById("modal-revisao").style.display = "flex";
    document.getElementById('input-revisao-data').valueAsDate = new Date();
}

function fecharModalRevisao() {
    document.getElementById("modal-revisao").style.display = "none";
    document.getElementById('input-revisao-texto').value = '';
    document.getElementById('input-revisao-data').value = '';
}

async function salvarRevisao() {
    const texto = document.getElementById('input-revisao-texto').value;
    const dataRevisao = document.getElementById('input-revisao-data').value;

    if (!texto || !dataRevisao) {
        alert('Por favor, preencha todos os campos.');
        return;
    }

    try {
        const res = await fetch('/api/lembretes/criar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                texto: texto,
                data_revisao: dataRevisao
            })
        });
        if (res.ok) {
            alert('Lembrete agendado com sucesso!');
            fecharModalRevisao();
            const activeTab = document.querySelector('.revision-tabs .tab-button.active');
            if (activeTab) {
                carregarRevisoesPorStatus(activeTab.dataset.status);
            }
        } else {
            alert('Erro ao agendar lembrete.');
        }
    } catch (error) {
        console.error('Erro ao salvar lembrete:', error);
        alert('Erro na comunicação com o servidor.');
    }
}

async function carregarRevisoesPorStatus(statusFilter = 'programadas') {
    const timelineContainer = document.getElementById('revisoes-timeline-container');
    if (!timelineContainer) return;

    timelineContainer.innerHTML = '<p style="text-align:center; padding: 20px;">Carregando revisões...</p>';

    try {
        const response = await fetch(`/api/revisoes?status=${statusFilter}&t=${new Date().getTime()}`);
        if (!response.ok) throw new Error(`Falha ao carregar revisões: ${response.statusText}`);

        const data = await response.json();
        const revisoes = data.revisoes;
        const counts = data.counts;

        document.getElementById('count-programadas').textContent = counts.programadas;
        document.getElementById('count-atrasadas').textContent = counts.atrasadas;
        document.getElementById('count-ignoradas').textContent = counts.ignoradas;
        document.getElementById('count-concluidas').textContent = counts.concluidas;

        if (revisoes.length === 0) {
            timelineContainer.innerHTML = '<p style="text-align:center; padding: 20px;">Nenhuma revisão encontrada para este status.</p>';
            return;
        }

        timelineContainer.innerHTML = '';
        const mesesAbrev = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
        const diasSemanaAbrev = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

        const revisoesAgrupadas = revisoes.reduce((acc, revisao) => {
            const dataKey = revisao.data_agendada;
            if (!acc[dataKey]) acc[dataKey] = [];
            acc[dataKey].push(revisao);
            return acc;
        }, {});

        const datasOrdenadas = Object.keys(revisoesAgrupadas).sort();

        for (const dataKey of datasOrdenadas) {
            const grupo = revisoesAgrupadas[dataKey];
            const dataObj = new Date(dataKey + 'T00:00:00');
            const groupDiv = document.createElement('div');
            groupDiv.className = 'timeline-date-group';

            let itemsHtml = '';
            grupo.sort((a, b) => a.disciplina.localeCompare(b.disciplina) || (a.topico || '').localeCompare(b.topico || ''));

            grupo.forEach(item => {
                const isConcluidoClass = item.status === 'concluidas' ? 'item-concluido-revision' : '';
                const topicoDisplay = item.topico ? ` - ${item.topico}` : '';

                let actionsHtml = '';
                if (item.status === 'programadas' || item.status === 'atrasadas') {
                    actionsHtml = `
                        <button onclick="marcarRevisaoComo('concluido', '${item.id}')" title="Marcar como Concluída"><i class="bi bi-check-circle"></i></button>
                        <button onclick="marcarRevisaoComo('ignorada', '${item.id}')" title="Ignorar Revisão"><i class="bi bi-slash-circle"></i></button>
                        <button onclick="removerRevisao('${item.id}')" title="Remover Revisão"><i class="bi bi-trash"></i></button>
                    `;
                } else if (item.status === 'ignoradas') {
                    actionsHtml = `
                        <button onclick="restaurarRevisao('${item.id}')" title="Restaurar Revisão"><i class="bi bi-arrow-counterclockwise"></i></button>
                        <button onclick="removerRevisao('${item.id}')" title="Remover Permanentemente"><i class="bi bi-trash"></i></button>
                    `;
                }

                itemsHtml += `
                    <div class="timeline-item ${isConcluidoClass}">
                        <div class="timeline-item-info">
                            <div class="disciplina">${item.disciplina}${topicoDisplay}</div>
                            <div class="topico">${item.tipo_estudo}</div>
                        </div>
                        <div class="timeline-item-stats">
                            <div class="stat"><i class="bi bi-clock"></i> ${item.tempo_estimado_minutos}min</div>
                        </div>
                        <div class="timeline-item-actions">
                            ${actionsHtml}
                        </div>
                    </div>
                `;
            });

            groupDiv.innerHTML = `
                <div class="timeline-date-header">
                    <div class="date-day">${String(dataObj.getDate()).padStart(2, '0')}</div>
                    <div class="date-month-year">${mesesAbrev[dataObj.getMonth()]}/${String(dataObj.getFullYear()).slice(2)} ${diasSemanaAbrev[dataObj.getDay()]}</div>
                </div>
                <div class="timeline-content">
                    ${itemsHtml}
                </div>
            `;
            timelineContainer.appendChild(groupDiv);
        }
    } catch (error) {
        console.error('Erro ao carregar revisões:', error);
        timelineContainer.innerHTML = '<p style="text-align:center; padding: 20px; color: #e74c3c;">Erro ao carregar revisões.</p>';
    }
}

async function marcarRevisaoComo(status, revisaoId) {
    let endpoint = '';
    let confirmMsg = '';
    if (status === 'concluido') {
        endpoint = `/api/revisoes/concluir/${revisaoId}`;
        confirmMsg = 'Tem certeza que deseja marcar esta revisão como concluída?';
    } else if (status === 'ignorada') {
        endpoint = `/api/revisoes/ignorar/${revisaoId}`;
        confirmMsg = 'Tem certeza que deseja ignorar esta revisão?';
    } else {
        return;
    }

    mostrarConfirmacao(confirmMsg, async () => {
        try {
            const res = await fetch(endpoint, {
                method: 'POST'
            });
            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(errorData.error || 'Falha ao atualizar status da revisão.');
            }
            alert('Status da revisão atualizado com sucesso!');
            const activeTabButton = document.querySelector('.revision-tabs .tab-button.active');
            const currentStatusFilter = activeTabButton ? activeTabButton.dataset.status : 'programadas';

            await carregarRevisoesPorStatus(currentStatusFilter);

            carregarTudo();
            carregarPlanejamentoSemanal();
        } catch (error) {
            console.error('Erro ao atualizar revisão:', error);
            alert(`Não foi possível atualizar o status da revisão: ${error.message}`);
        }
    });
}

async function restaurarRevisao(revisaoId) {
    mostrarConfirmacao('Tem certeza que deseja restaurar esta revisão para a fila de estudos de hoje?', async () => {
        try {
            const res = await fetch(`/api/revisoes/restaurar/${revisaoId}`, {
                method: 'POST'
            });
            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(errorData.error || 'Falha ao restaurar revisão.');
            }
            alert('Revisão restaurada com sucesso!');

            const activeTab = document.querySelector('.revision-tabs .tab-button.active');
            if (activeTab) {
                carregarRevisoesPorStatus(activeTab.dataset.status);
            }

            carregarTudo();
            carregarPlanejamentoSemanal();

        } catch (error) {
            console.error('Erro ao restaurar revisão:', error);
            alert(`Não foi possível restaurar a revisão: ${error.message}`);
        }
    });
}


async function removerRevisao(revisaoId) {
    mostrarConfirmacao('Tem certeza que deseja remover esta revisão permanentemente?', async () => {
        try {
            const res = await fetch(`/api/revisoes/remover/${revisaoId}`, {
                method: 'DELETE'
            });
            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(errorData.error || 'Falha ao remover revisão.');
            }
            alert('Revisão removida com sucesso!');
            const activeTab = document.querySelector('.revision-tabs .tab-button.active');
            if (activeTab) {
                carregarRevisoesPorStatus(activeTab.dataset.status);
            }
            carregarTudo();
            carregarPlanejamentoSemanal();
        } catch (error) {
            console.error('Erro ao remover revisão:', error);
            alert(`Não foi possível remover a revisão: ${error.message}`);
        }
    });
}

async function carregarCatalogoPlanos() {
    const container = document.getElementById('catalogo-planos-container');
    const filtro = document.getElementById('filtro-pesquisa').value.toLowerCase();
    try {
        if (state.catalogoCompleto.length === 0) {
            const response = await fetch('/api/catalogo/planos');
            if (!response.ok) throw new Error('Falha ao carregar catálogo de planos.');
            state.catalogoCompleto = await response.json();
        }

        const planosFiltrados = state.catalogoCompleto.filter(plano =>
            (plano.nome && plano.nome.toLowerCase().includes(filtro)) ||
            (plano.cargos && plano.cargos.toLowerCase().includes(filtro))
        );

        container.innerHTML = '';
        if (planosFiltrados.length === 0) {
            container.innerHTML = '<p style="text-align:center; padding: 20px;">Nenhum edital encontrado para sua busca.</p>';
            return;
        }

        planosFiltrados.forEach(plano => {
            const item = document.createElement('div');
            item.className = 'catalogo-item';
            item.innerHTML = `
                <img src="${plano.imagem_url || 'https://via.placeholder.com/50'}" alt="Logo do Plano">
                <div class="info"><h4>${plano.nome}</h4><p>${plano.cargos}</p></div>
                <button onclick="adicionarPlano('${plano.id}')">Adicionar</button>
            `;
            container.appendChild(item);
        });
    } catch (error) {
        console.error('Erro ao carregar catálogo de planos:', error);
        container.innerHTML = '<p style="text-align:center; padding: 20px; color: #e74c3c;">Não foi possível carregar os editais.</p>';
    }
}


async function carregarUltimasAtividades() {
    const listaContainer = document.getElementById('ultimas-atividades-lista');
    listaContainer.innerHTML = '<li>Carregando...</li>';

    try {
        const response = await fetch(`/api/atividades/ultimas?t=${new Date().getTime()}`);
        if (!response.ok) throw new Error('Falha ao buscar últimas atividades.');
        const atividades = await response.json();

        if (atividades.length === 0) {
            listaContainer.innerHTML = '<li>Nenhuma atividade recente registrada.</li>';
            return;
        }

        listaContainer.innerHTML = '';
        const meses = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
        const diasSemana = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SAB"];

        atividades.slice(0, 20).forEach(atividade => {
            const li = document.createElement('li');
            const data = new Date(atividade.data);
            const dia = String(data.getDate()).padStart(2, '0');
            const mesAno = `${meses[data.getMonth()]}/${String(data.getFullYear()).slice(2)}`;
            const diaSemana = diasSemana[data.getDay()];

            let tempoStr = '';
            if (atividade.duracao_minutos > 0) {
                const h = Math.floor(atividade.duracao_minutos / 60);
                const m = atividade.duracao_minutos % 60;
                tempoStr = `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}min`;
            }

            let questoesStr = '';
            const totalQuestoes = (atividade.acertos || 0) + (atividade.erros || 0);
            if (totalQuestoes > 0) {
                questoesStr = `${totalQuestoes} questões`;
            }

            const topicoHtml = atividade.topico ? `<div class="topico">${atividade.topico}</div>` : '';

            li.innerHTML = `
                <div class="atividade-header">
                    <div class="atividade-data-timeline">
                        <span class="atividade-dia">${dia}</span>
                        <div class="atividade-mes-dia-semana">
                            ${mesAno}<br>${diaSemana}
                        </div>
                    </div>
                    <div class="atividade-tempo-questoes">
                        ${tempoStr ? `<i class="bi bi-clock"></i> ${tempoStr}` : ''}
                        ${tempoStr && questoesStr ? '&nbsp; | &nbsp;' : ''}
                        ${questoesStr ? `<i class="bi bi-check2-circle"></i> ${questoesStr}` : ''}
                    </div>
                </div>
                <div class="atividade-corpo">
                    <div class="disciplina">${atividade.disciplina}</div>
                    ${topicoHtml}
                </div>
            `;
            listaContainer.appendChild(li);
        });

    } catch (error) {
        console.error("Erro ao carregar últimas atividades:", error);
        listaContainer.innerHTML = '<li>Erro ao carregar atividades.</li>';
    }
}

function abrirModalCalendario() {
    state.calendarYear = new Date().getFullYear();
    document.getElementById("modal-calendario").style.display = "flex";
    renderCalendarioManual(state.calendarYear);
}

function fecharModalCalendario() {
    document.getElementById("modal-calendario").style.display = "none";
}

function mudarAnoCalendario(offset) {
    state.calendarYear += offset;
    renderCalendarioManual(state.calendarYear);
}

async function renderCalendarioManual(year) {
    const container = document.getElementById('cal-heatmap-container');
    const yearDisplay = document.getElementById('calendar-year');
    if (!container || !yearDisplay) return;

    yearDisplay.textContent = year;
    container.innerHTML = '<p style="text-align: center; color: #ccc;">A carregar calendário...</p>';

    try {
        const response = await fetch('/api/estudo/heatmap-data');
        if (!response.ok) throw new Error('Falha ao buscar dados do heatmap.');
        const rawData = await response.json();

        const studiedDays = new Map();
        let firstStudyDate = null;

        for (const timestamp in rawData) {
            const date = new Date(parseInt(timestamp) * 1000);
            const dateString = date.toISOString().split('T')[0];
            studiedDays.set(dateString, rawData[timestamp]);

            const currentDate = new Date(date);
            currentDate.setHours(0, 0, 0, 0);
            if (!firstStudyDate || currentDate < firstStudyDate) {
                firstStudyDate = currentDate;
            }
        }

        container.innerHTML = '';
        const weekDays = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
        const diasDaSemanaNomes = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        for (let i = 0; i < 12; i++) {
            const monthWrapper = document.createElement('div');
            monthWrapper.className = 'ch-month-wrapper';

            const monthName = document.createElement('div');
            monthName.className = 'ch-month-name';
            monthName.textContent = new Date(year, i).toLocaleString('pt-BR', {
                month: 'long'
            });

            const gridWrapper = document.createElement('div');
            gridWrapper.className = 'calendar-grid-wrapper';

            const grid = document.createElement('div');
            grid.className = 'calendar-grid';

            weekDays.forEach(day => {
                const headerCell = document.createElement('div');
                headerCell.className = 'calendar-header';
                headerCell.textContent = day;
                grid.appendChild(headerCell);
            });

            const firstDayOfMonth = new Date(year, i, 1);
            let dayOfWeek = firstDayOfMonth.getDay();
            dayOfWeek = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

            for (let j = 0; j < dayOfWeek; j++) {
                const emptyCell = document.createElement('div');
                emptyCell.className = 'calendar-day-cell empty';
                grid.appendChild(emptyCell);
            }

            const daysInMonth = new Date(year, i + 1, 0).getDate();
            for (let day = 1; day <= daysInMonth; day++) {
                const cellDate = new Date(year, i, day);
                cellDate.setHours(0, 0, 0, 0);
                const dateString = cellDate.toISOString().split('T')[0];

                const dayCell = document.createElement('div');
                dayCell.className = 'calendar-day-cell';

                const value = studiedDays.get(dateString);

                if (value !== undefined && value > 0) {
                    if (value >= 120) dayCell.classList.add('studied-3');
                    else if (value >= 60) dayCell.classList.add('studied-2');
                    else dayCell.classList.add('studied-1');
                } else if (firstStudyDate && cellDate >= firstStudyDate && cellDate < today) {
                    dayCell.classList.add('not-studied');
                }

                const diaSemanaNome = diasDaSemanaNomes[cellDate.getDay()];
                const dataFormatada = cellDate.toLocaleDateString('pt-BR');
                let textoEstudo = 'Nenhum estudo';
                if (value > 0) {
                    textoEstudo = `${value} minutos`;
                } else if (firstStudyDate && cellDate >= firstStudyDate && cellDate < today && value === undefined) {
                    textoEstudo = 'Dia não estudado';
                }
                dayCell.title = `${textoEstudo} em ${diaSemanaNome}, ${dataFormatada}`;

                grid.appendChild(dayCell);
            }

            gridWrapper.appendChild(grid);
            monthWrapper.appendChild(monthName);
            monthWrapper.appendChild(gridWrapper);
            container.appendChild(monthWrapper);
        }
    } catch (error) {
        console.error("Erro ao renderizar o calendário:", error);
        container.innerHTML = '<p style="text-align: center; color: #e74c3c;">Erro ao carregar o calendário de atividades.</p>';
    }
}

async function carregarPlanejamentoSemanal() {
    const gridContainer = document.getElementById('planejamento-semanal-grid');
    const emptyStateContainer = document.getElementById('planejamento-empty-state');
    const actionsHeader = document.getElementById('planejamento-actions');
    const currentWeekDisplay = document.getElementById('current-week-display');

    const dataInicioExibicao = getStartOfWeek(state.dataSemanaAtual);

    const dataFimExibicao = new Date(dataInicioExibicao);
    dataFimExibicao.setDate(dataFimExibicao.getDate() + 6);

    currentWeekDisplay.textContent = `Semana de ${dataInicioExibicao.toLocaleDateString('pt-BR')} a ${dataFimExibicao.toLocaleDateString('pt-BR')}`;

    gridContainer.style.display = 'none';
    emptyStateContainer.style.display = 'none';

    gridContainer.innerHTML = '<p style="text-align:center;">Carregando planejamento...</p>';
    gridContainer.style.display = 'grid';

    if (!state.planoAtivoId) {
        gridContainer.style.display = 'none';
        emptyStateContainer.style.display = 'flex';
        actionsHeader.style.display = 'none';
        emptyStateContainer.querySelector('h3').textContent = 'Nenhum plano de estudos ativo';
        emptyStateContainer.querySelector('p').textContent = 'Por favor, ative um plano na aba "Planos" para começar a planejar seus estudos.';
        emptyStateContainer.querySelector('button').style.display = 'none';
        return;
    }

    try {
        const planoDetalhes = await fetch(`/api/plano/${state.planoAtivoId}/detalhes?t=${new Date().getTime()}`).then(res => res.json());
        const temQualquerPlanejamento = planoDetalhes && planoDetalhes.planejamento_detalhado && planoDetalhes.planejamento_detalhado.length > 0;

        const dataInicioBackend = formatDateToISO(dataInicioExibicao);
        const dataFimBackend = formatDateToISO(dataFimExibicao);

        const response = await fetch(`/api/planejamento/semanal?data_inicio=${dataInicioBackend}&data_fim=${dataFimBackend}&t=${new Date().getTime()}`);

        if (!response.ok) {
            const errorBody = await response.json().catch(() => ({
                error: 'Erro desconhecido.'
            }));
            throw new Error(`Falha ao carregar o planejamento semanal: ${errorBody.error || response.statusText}`);
        }

        const result = await response.json();
        planejamentoSemanalAtual = result.planning_data;

        if (!temQualquerPlanejamento) {
            gridContainer.style.display = 'none';
            actionsHeader.style.display = 'none';
            emptyStateContainer.style.display = 'flex';
            emptyStateContainer.querySelector('h3').textContent = 'Ops, parece que você ainda não tem um planejamento';
            emptyStateContainer.querySelector('p').textContent = 'Já dizia Benjamin Franklin, "Se você falha em planejar, está planejando falhar". Vamos criar seu ciclo de estudos?';
            emptyStateContainer.querySelector('button').style.display = 'inline-block';
        } else {
            gridContainer.style.display = 'grid';
            emptyStateContainer.style.display = 'none';
            actionsHeader.style.display = 'flex';

            gridContainer.innerHTML = '';

            const diasDaSemana = { "segunda": "Segunda-feira", "terca": "Terça-feira", "quarta": "Quarta-feira", "quinta": "Quinta-feira", "sexta": "Sexta-feira", "sabado": "Sábado", "domingo": "Domingo" };
            const ordemExibicaoDias = [ "segunda", "terca", "quarta", "quinta", "sexta", "sabado", "domingo" ];

            ordemExibicaoDias.forEach(diaKey => {
                const diaNome = diasDaSemana[diaKey];
                const atividadesDoDia = planejamentoSemanalAtual[diaKey] || [];
                const card = document.createElement('div');
                card.className = 'dia-planejamento-card';
                card.innerHTML = `<h4>${diaNome}</h4><ul id="lista-${diaKey}"></ul>`;
                const ul = card.querySelector('ul');

                const itensAtivos = atividadesDoDia.filter(item => item.status !== 'ignoradas');

                if (itensAtivos.length === 0) {
                    ul.innerHTML = '<li class="no-items">Nenhum item planejado para esta data.</li>';
                } else {
                    itensAtivos.forEach((item, index) => {
    const li = document.createElement('li');
    // ... (código para adicionar classe 'item-concluido') ...
    const tipoEstudoTag = item.tipo_estudo ? `<span class="tag-estudo tag-${item.tipo_estudo.toLowerCase()}">${item.tipo_estudo}</span>` : '';

    li.innerHTML = `
    <div class="item-info">
        <span class="item-titulo">${item.disciplina} ${item.topico ? `- <strong>${item.topico}</strong>` : ''}</span>
        <div class="item-detalhes">
            ${tipoEstudoTag}
            <span class="progresso-tempo"><i class="bi bi-clock"></i> ${item.tempo_estimado_minutos}min</span>
        </div>
    </div>
    <div class="item-actions">
        <button onclick="iniciarEstudoAPartirDoPlanejamento('${item.disciplina}', '${item.topico || ''}')" title="Iniciar Cronômetro">
            <i class="bi bi-play-circle"></i>
        </button>
        <button onclick="abrirModalEstudoParaItemPlanejado('${item.disciplina}', '${item.topico || ''}', ${item.tempo_estimado_minutos}, '${item.tipo_estudo}')">
            <i class="bi bi-plus-circle"></i> 
        </button>
        <button onclick="editarItemPlanejamento('${diaKey}', ${index})"><i class="bi bi-pencil"></i></button>
        <button onclick="removerItemPlanejamento('${diaKey}', ${index})"><i class="bi bi-trash"></i></button>
    </div>
`;
    ul.appendChild(li);
});
                }
                gridContainer.appendChild(card);
            });
        }
    } catch (error) {
        console.error('Erro ao carregar planejamento semanal:', error);
        emptyStateContainer.style.display = 'none';
        gridContainer.innerHTML = '<p style="text-align:center; color: #e74c3c;">Erro ao carregar o planejamento semanal.</p>';
        gridContainer.style.display = 'grid';
    }
}


async function abrirModalPlanejamentoItem(diaKey = null, index = -1) {
    let disciplinaInput = document.getElementById('input-planejamento-disciplina');
    let topicoInput = document.getElementById('input-planejamento-topico');

    disciplinaInput.value = '';
    topicoInput.value = '';
    topicoInput.disabled = true;
    topicoInput.placeholder = 'Selecione uma disciplina primeiro...';
    setupAutocomplete(topicoInput, []);

    if (diaKey && index !== -1) {
        editingItem = { diaKey, index };
        document.querySelector('#modal-planejamento-item h3').textContent = 'Editar Item do Planejamento';
        const item = planejamentoSemanalAtual[diaKey][index];
        document.getElementById('input-planejamento-dia').value = diaKey;
        disciplinaInput.value = item.disciplina;
        topicoInput.value = item.topico || '';
        document.getElementById('input-planejamento-tempo').value = item.tempo_estimado_minutos;
    } else {
        editingItem = null;
        document.querySelector('#modal-planejamento-item h3').textContent = 'Adicionar Item ao Planejamento';
        document.getElementById('input-planejamento-dia').value = 'segunda';
        document.getElementById('input-planejamento-tempo').value = '';
    }

    if (!state.planoAtivoId) {
        disciplinaInput.placeholder = 'Nenhum plano ativo';
        return;
    }

    try {
        if (!planoDetalhesCache) {
             const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
             if (!res.ok) throw new Error('Falha ao carregar detalhes do plano.');
             planoDetalhesCache = await res.json();
        }

        const nomesDisciplinas = planoDetalhesCache.disciplinas.map(d => d.nome).filter(Boolean);
        
        disciplinaInput = setupAutocomplete(disciplinaInput, nomesDisciplinas, (disciplinaSelecionada) => {
            atualizarTopicosPlanejamento(disciplinaSelecionada);
        }, true);


        if(editingItem) {
            atualizarTopicosPlanejamento(disciplinaInput.value);
        }

    } catch (error) {
        console.error('Erro ao configurar modal de planejamento:', error);
        disciplinaInput.placeholder = 'Erro ao carregar disciplinas';
    }
    
    document.getElementById("modal-planejamento-item").style.display = "flex";
}




function fecharModalPlanejamentoItem() {
    document.getElementById("modal-planejamento-item").style.display = "none";
    editingItem = null;
}

async function preencherDisciplinasPlanejamento() {
    const selectDisciplina = document.getElementById('input-planejamento-disciplina');
    selectDisciplina.innerHTML = '<option value="">Carregando...</option>';
    if (!state.planoAtivoId) {
        selectDisciplina.innerHTML = '<option value="">Nenhum plano ativo</option>';
        return;
    }

    try {
        if (!planoDetalhesCache) {
             const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
             if (!res.ok) throw new Error('Falha ao carregar detalhes do plano.');
             planoDetalhesCache = await res.json();
        }

        selectDisciplina.innerHTML = '<option value="">Selecione a Disciplina</option>';
        planoDetalhesCache.disciplinas.forEach(disciplina => {
            const option = document.createElement('option');
            option.value = disciplina.nome;
            option.textContent = disciplina.nome;
            selectDisciplina.appendChild(option);
        });
    } catch (error) {
        console.error('Erro ao preencher disciplinas para planejamento:', error);
        selectDisciplina.innerHTML = '<option value="">Erro ao carregar</option>';
    }
}

async function salvarItemPlanejamento() {
    const dia = document.getElementById('input-planejamento-dia').value;
    const disciplina = document.getElementById('input-planejamento-disciplina').value;
    const topico = document.getElementById('input-planejamento-topico').value.trim();
    const tempo = parseInt(document.getElementById('input-planejamento-tempo').value);

    if (!dia || !disciplina || isNaN(tempo) || tempo <= 0) {
        alert('Por favor, preencha o dia, a disciplina e o tempo estimado corretamente.');
        return;
    }

    const newItem = {
        disciplina: disciplina,
        topico: topico,
        tempo_estimado_minutos: tempo,
        status: "planejado",
        tipo_estudo: "TEORIA"
    };

    const currentWeekStart = getStartOfWeek(state.dataSemanaAtual);

    let targetDate = new Date(currentWeekStart);
    let targetDayIndex;

    switch (dia) {
        case "segunda": targetDayIndex = 0; break;
        case "terca": targetDayIndex = 1; break;
        case "quarta": targetDayIndex = 2; break;
        case "quinta": targetDayIndex = 3; break;
        case "sexta": targetDayIndex = 4; break;
        case "sabado": targetDayIndex = 5; break;
        case "domingo": targetDayIndex = 6; break;
        default: return;
    }

    targetDate.setDate(currentWeekStart.getDate() + targetDayIndex);
    const targetDateISO = formatDateToISO(targetDate);

    let planosDetalhes = await fetch(`/api/plano/${state.planoAtivoId}/detalhes?t=${new Date().getTime()}`).then(res => res.json());
    let planejamento_detalhado = planosDetalhes.planejamento_detalhado || [];

    let dayFound = false;
    for (let i = 0; i < planejamento_detalhado.length; i++) {
        if (planejamento_detalhado[i].data === targetDateISO) {
            planejamento_detalhado[i].itens.push(newItem);
            dayFound = true;
            break;
        }
    }

    if (!dayFound) {
        const map_weekday_to_nome_dia = { 0: "domingo", 1: "segunda", 2: "terca", 3: "quarta", 4: "quinta", 5: "sexta", 6: "sabado" };
        planejamento_detalhado.push({
            data: targetDateISO,
            dia_semana: map_weekday_to_nome_dia[targetDate.getDay()],
            itens: [newItem]
        });
        planejamento_detalhado.sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime());
    }

    if (planoDetalhesCache && planoDetalhesCache.id === state.planoAtivoId) {
        planoDetalhesCache.planejamento_detalhado = planejamento_detalhado;
    }

    try {
        const res = await fetch('/api/planejamento/salvar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(planejamento_detalhado)
        });

        if (res.ok) {
            alert('Item do planejamento salvo com sucesso!');
            fecharModalPlanejamentoItem();
            carregarPlanejamentoSemanal();
            carregarTudo();
        } else {
            const errorData = await res.json();
            alert(`Erro ao salvar item do planejamento: ${errorData.error || 'Erro desconhecido.'}`);
        }
    } catch (error) {
        console.error('Erro ao salvar planejamento:', error);
        alert('Erro na comunicação com o servidor ao salvar o planejamento.');
    }
}

async function removerItemPlanejamento(diaKey, index) {
    alert("Funcionalidade de remover item desabilitada temporariamente.");
    return;
}

function editarItemPlanejamento(diaKey, index) {
    alert("Funcionalidade de editar item desabilitada temporariamente.");
    return;
}

async function carregarEstatisticas() {
    const statsChartsGridContent = document.getElementById('stats-charts-grid-content');
    statsChartsGridContent.innerHTML = `<p style="text-align:center; padding: 50px; grid-column: 1 / -1;">Carregando estatísticas...</p>`;

    if (!state.planoAtivoId) {
        statsChartsGridContent.innerHTML = '<p style="text-align:center; padding: 50px; grid-column: 1 / -1;">Ative um plano para visualizar as estatísticas.</p>';
        return;
    }

    if (chartDesempenhoPorDisciplinaInstance) chartDesempenhoPorDisciplinaInstance.destroy();
    if (chartTempoPorDisciplinaInstance) chartTempoPorDisciplinaInstance.destroy();
    if (chartHorasEstudoDiaInstance) chartHorasEstudoDiaInstance.destroy();

    statsChartsGridContent.innerHTML = `
        <div class="progresso-edital-card">
            <h3>Progresso Geral do Edital</h3>
            <p class="value-percent" id="estatisticas-progresso-edital-percent">--%</p>
            <p class="details-text" id="estatisticas-progresso-edital-details">
                <span class="green" id="estatisticas-topicos-concluidos">--</span> Tópicos Concluídos<br/>
                <span class="red" id="estatisticas-topicos-pendentes">--</span> Tópicos Pendentes
            </p>
        </div>
        <div class="home-card chart-card">
            <h3>Disciplinas x Horas de Estudo</h3>
            <canvas id="chartTempoPorDisciplina"></canvas>
        </div>
        <div class="home-card chart-card">
            <h3>Disciplinas x Desempenho</h3>
            <canvas id="chartDesempenhoPorDisciplina"></canvas>
        </div>
        <div class="home-card chart-card full-width">
            <h3>Horas de Estudo por Dia (Últimos 30 dias)</h3>
            <canvas id="chartHorasEstudoDia"></canvas>
        </div>
        <div class="table-container full-width">
            <h3>Tópicos x Desempenho
                <button onclick="abrirModalConfigCoresDesempenho()" style="background:none; border:none; color: #f0f0f0; cursor:pointer; font-size:0.9em;"><i class="bi bi-gear-fill"></i> Configurar Cores</button>
            </h3>
            <table class="stats-table" id="tabela-topicos-desempenho">
                <thead>
                    <tr>
                        <th data-sort-by="disciplina">Disciplina <i class="bi bi-caret-down-fill"></i></th>
                        <th data-sort-by="topico">Tópico <i class="bi bi-caret-down-fill"></i></th>
                        <th data-sort-by="acertos">Acertos <i class="bi bi-caret-down-fill"></i></th>
                        <th data-sort-by="erros">Erros <i class="bi bi-caret-down-fill"></i></th>
                        <th data-sort-by="questoes_resolvidas">Total <i class="bi bi-caret-down-fill"></i></th>
                        <th data-sort-by="desempenho">Desempenho <i class="bi bi-caret-down-fill"></i></th>
                    </tr>
                </thead>
                <tbody></tbody>
            </table>
        </div>
    `;

    try {
        const [
            desempenhoPorDisciplinaData,
            tempoPorDisciplinaData,
            horasEstudoDiaData,
            dashboardData,
            topicosDesempenhoData,
            coresConfig
        ] = await Promise.all([
            fetch('/api/estatisticas/desempenho-por-disciplina').then(res => res.json()),
            fetch('/api/estatisticas/tempo-por-disciplina').then(res => res.json()),
            fetch('/api/estudo/diario?days=30').then(res => res.json()),
            fetch(`/api/dashboard?t=${new Date().getTime()}`).then(res => res.json()),
            fetch('/api/estatisticas/desempenho-por-topico').then(res => res.json()),
            fetch('/api/config/cores-desempenho').then(res => res.json())
        ]);

        state.coresDesempenho = coresConfig;
        state.topicosDesempenhoData = topicosDesempenhoData;

        renderProgressoEditalText(dashboardData);
        renderChartTempoPorDisciplina(tempoPorDisciplinaData);
        renderChartDesempenhoPorDisciplina(desempenhoPorDisciplinaData);
        renderChartHorasEstudoDia(horasEstudoDiaData);
        renderTabelaTopicosDesempenho(topicosDesempenhoData);

    } catch (error) {
        console.error('Erro ao carregar dados das estatísticas:', error);
        statsChartsGridContent.innerHTML = '<p style="text-align:center; padding: 50px; grid-column: 1 / -1;">Erro ao carregar as estatísticas.</p>';
    }
}

function renderProgressoEditalText(data) {
    const percentElement = document.getElementById('estatisticas-progresso-edital-percent');
    const concluidosElement = document.getElementById('estatisticas-topicos-concluidos');
    const pendentesElement = document.getElementById('estatisticas-topicos-pendentes');

    if (!percentElement || !concluidosElement || !pendentesElement) return;

    const progressoPercentual = data.progressoEdital || 0;
    const topicosConcluidos = data.topicosConcluidos || 0;
    const totalTopicos = data.totalTopicos || 0;
    const topicosPendentes = totalTopicos - topicosConcluidos;

    percentElement.textContent = `${progressoPercentual}%`;
    concluidosElement.textContent = topicosConcluidos;
    pendentesElement.textContent = topicosPendentes;
}


function renderChartDesempenhoPorDisciplina(data) {
    const ctx = document.getElementById('chartDesempenhoPorDisciplina');
    if (!ctx) return;
    const chartContext = ctx.getContext('2d');

    if (!data || data.length === 0) {
        ctx.style.display = 'none';
        const parent = ctx.parentElement;
        if (parent && !parent.querySelector('.no-data-message')) {
            const msg = document.createElement('p');
            msg.className = 'no-data-message';
            msg.style.textAlign = 'center';
            msg.style.color = '#888';
            msg.textContent = 'Sem dados de desempenho para exibir.';
            parent.appendChild(msg);
        }
        return;
    }

    const labels = data.map(item => item.disciplina);
    const desempenhos = data.map(item => item.percentual_acerto);
    const acertos = data.map(item => item.acertos);
    const erros = data.map(item => item.erros);
    const totalQuestoes = data.map(item => item.total_questoes);

    if (chartDesempenhoPorDisciplinaInstance) chartDesempenhoPorDisciplinaInstance.destroy();

    chartDesempenhoPorDisciplinaInstance = new Chart(chartContext, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Desempenho (%)',
                data: desempenhos,
                backgroundColor: 'rgba(52, 152, 219, 0.7)',
                borderColor: 'rgba(52, 152, 219, 1)',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: 'y',
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const dataIndex = context.dataIndex;
                            return [
                                `Desempenho: ${desempenhos[dataIndex]}%`,
                                `Total Questões: ${totalQuestoes[dataIndex]}`,
                                `Acertos: ${acertos[dataIndex]}`,
                                `Erros: ${erros[dataIndex]}`
                            ];
                        }
                    }
                },
                datalabels: false
            },
            scales: {
                x: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: 'Desempenho (%)',
                        color: '#f0f0f0'
                    },
                    ticks: {
                        color: '#ccc'
                    },
                    grid: {
                        color: '#333'
                    },
                    max: 100
                },
                y: {
                    ticks: {
                        color: '#ccc'
                    },
                    grid: {
                        color: '#333'
                    }
                }
            },
        }
    });
}


function renderChartTempoPorDisciplina(data) {
    const ctx = document.getElementById('chartTempoPorDisciplina');
    if (!ctx) return;
    const chartContext = ctx.getContext('2d');

    if (!data || data.length === 0) {
        ctx.style.display = 'none';
        const parent = ctx.parentElement;
        if (parent && !parent.querySelector('.no-data-message')) {
            const msg = document.createElement('p');
            msg.className = 'no-data-message';
            msg.style.textAlign = 'center';
            msg.style.color = '#888';
            msg.textContent = 'Sem dados de tempo de estudo para exibir.';
            parent.appendChild(msg);
        }
        return;
    }

    data.sort((a, b) => b.tempo_minutos - a.tempo_minutos);

    const labels = data.map(item => item.disciplina);
    const tempos = data.map(item => item.tempo_minutos);

    if (chartTempoPorDisciplinaInstance) chartTempoPorDisciplinaInstance.destroy();

    chartTempoPorDisciplinaInstance = new Chart(chartContext, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Minutos Estudados',
                data: tempos,
                backgroundColor: 'rgba(26, 188, 156, 0.7)',
                borderColor: 'rgba(26, 188, 156, 1)',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: 'y',
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const minutes = context.raw;
                            const hours = Math.floor(minutes / 60);
                            const remainingMinutes = minutes % 60;
                            return `${hours}h ${remainingMinutes}min`;
                        }
                    }
                },
                datalabels: false
            },
            scales: {
                x: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: 'Minutos Estudados',
                        color: '#f0f0f0'
                    },
                    ticks: {
                        color: '#ccc'
                    },
                    grid: {
                        color: '#333'
                    }
                },
                y: {
                    ticks: {
                        color: '#ccc'
                    },
                    grid: {
                        color: '#333'
                    }
                }
            }
        }
    });
}


function renderChartHorasEstudoDia(data) {
    const ctx = document.getElementById('chartHorasEstudoDia');
    if (!ctx) return;

    const parent = ctx.parentElement;
    const chartContext = ctx.getContext('2d');

    const hasData = data && data.some(item => item.minutes > 0);

    if (!hasData) {
        ctx.style.display = 'none';
        if (parent && !parent.querySelector('.no-data-message')) {
            const msg = document.createElement('p');
            msg.className = 'no-data-message';
            msg.style.textAlign = 'center';
            msg.style.color = '#888';
            msg.textContent = 'Sem dados de horas de estudo no período.';
            parent.appendChild(msg);
        }
        if (chartHorasEstudoDiaInstance) chartHorasEstudoDiaInstance.destroy();
        return;
    }

    const labels = data.map(item => {
        const date = new Date(item.date + 'T00:00:00');
        return date.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit'
        });
    });
    const horasData = data.map(item => parseFloat((item.minutes / 60).toFixed(1)));

    if (chartHorasEstudoDiaInstance) chartHorasEstudoDiaInstance.destroy();

    chartHorasEstudoDiaInstance = new Chart(chartContext, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Horas de Estudo',
                data: horasData,
                backgroundColor: 'rgba(155, 89, 182, 0.7)',
                borderColor: 'rgba(155, 89, 182, 1)',
                borderWidth: 1
            }]
        },
        plugins: [ChartDataLabels],
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const dataIndex = context.dataIndex;
                            if (data[dataIndex]) {
                                const minutes = data[dataIndex].minutes;
                                const h = Math.floor(minutes / 60);
                                const m = minutes % 60;
                                return `${h}h ${m}min`;
                            }
                            return '';
                        }
                    }
                },
                datalabels: {
                    anchor: 'end',
                    align: 'end',
                    color: '#f0f0f0',
                    font: {
                        weight: 'bold',
                        size: 10,
                    },
                    formatter: (value, context) => value > 0 ? `${value.toFixed(1)}h` : null
                }
            },
            scales: {
                x: {
                    ticks: {
                        color: '#ccc'
                    },
                    grid: {
                        color: '#333'
                    }
                },
                y: {
                    beginAtZero: true,
                    title: {
                        display: false
                    },
                    ticks: {
                        color: '#ccc',
                        callback: value => value + 'h'
                    },
                    grid: {
                        color: '#333'
                    }
                }
            }
        }
    });
}

let currentSortColumn = null;
let currentSortDirection = 'asc';

async function renderTabelaTopicosDesempenho(data) {
    const tbody = document.querySelector('#tabela-topicos-desempenho tbody');
    if (!tbody) return;

    state.topicosDesempenhoData = data;
    tbody.innerHTML = '';

    if (!data || data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#888;">Nenhum dado de desempenho por tópico.</td></tr>`;
        return;
    }

    const sortedData = [...data];
    if (currentSortColumn) {
        sortedData.sort((a, b) => {
            let valA = a[currentSortColumn];
            let valB = b[currentSortColumn];
            if (typeof valA === 'string') valA = valA.toLowerCase();
            if (typeof valB === 'string') valB = valB.toLowerCase();
            if (valA < valB) return currentSortDirection === 'asc' ? -1 : 1;
            if (valA > valB) return currentSortDirection === 'asc' ? 1 : -1;
            return 0;
        });
    }

    sortedData.forEach(item => {
        const tr = document.createElement('tr');
        const desempenhoColor = getDesempenhoColor(item.desempenho);
        tr.innerHTML = `
            <td>${item.disciplina}</td>
            <td>${item.topico}</td>
            <td class="stat-col stat-col-acertos">${item.acertos}</td>
            <td class="stat-col stat-col-erros">${item.erros}</td>
            <td class="stat-col">${item.questoes_resolvidas}</td>
            <td><span class="desempenho-badge" style="background-color: ${desempenhoColor};">${item.desempenho}%</span></td>
        `;
        tbody.appendChild(tr);
    });

    document.querySelectorAll('#tabela-topicos-desempenho th[data-sort-by]').forEach(th => {
        th.onclick = () => sortTable(th.dataset.sortBy);
        const headerText = th.textContent.trim().split(' ')[0];
        th.innerHTML = `${headerText} <i class="bi bi-${getSortIcon(th.dataset.sortBy)}"></i>`;
    });
}

function getDesempenhoColor(percentual) {
    if (percentual < 50) return state.coresDesempenho.ruim;
    if (percentual < 70) return state.coresDesempenho.medio;
    return state.coresDesempenho.bom;
}

function sortTable(column) {
    if (currentSortColumn === column) {
        currentSortDirection = currentSortDirection === 'asc' ? 'desc' : 'asc';
    } else {
        currentSortColumn = column;
        currentSortDirection = 'asc';
    }
    renderTabelaTopicosDesempenho(state.topicosDesempenhoData);
}

function getSortIcon(column) {
    if (currentSortColumn === column) {
        return currentSortDirection === 'asc' ? 'caret-up-fill' : 'caret-down-fill';
    }
    return 'caret-down-fill';
}

async function abrirModalMetaDiaria() {
    try {
        const res = await fetch('/api/usuario/meta-diaria');
        const data = await res.json();
        document.getElementById('input-meta-diaria-horas').value = data.meta_horas_diarias || '';
    } catch (error) {
        console.error("Erro ao buscar meta diária:", error);
        document.getElementById('input-meta-diaria-horas').value = '';
    }
    document.getElementById('modal-meta-diaria').style.display = 'flex';
}

function fecharModalMetaDiaria() {
    document.getElementById('modal-meta-diaria').style.display = 'none';
}

async function salvarMetaDiaria() {
    const metaInput = document.getElementById('input-meta-diaria-horas');
    const metaHoras = parseFloat(metaInput.value);

    if (isNaN(metaHoras) || metaHoras < 0) {
        alert("Por favor, insira um valor válido para as horas (ex: 4 ou 4.5).");
        return;
    }

    try {
        const res = await fetch('/api/usuario/meta-diaria', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                meta_horas_diarias: metaHoras
            })
        });

        if (res.ok) {
            alert('Meta diária salva com sucesso!');
            fecharModalMetaDiaria();
        } else {
            const erro = await res.json();
            throw new Error(erro.error || 'Falha ao salvar a meta.');
        }
    } catch (error) {
        console.error('Erro ao salvar meta diária:', error);
        alert(`Não foi possível salvar a meta: ${error.message}`);
    }
}

async function abrirModalConfigCoresDesempenho() {
    document.getElementById("modal-config-cores").style.display = "flex";

    try {
        const response = await fetch('/api/config/cores-desempenho');
        if (!response.ok) throw new Error('Falha ao carregar cores de desempenho.');
        const cores = await response.json();
        state.coresDesempenho = cores;

        document.getElementById('input-cor-ruim').value = cores.ruim;
        document.getElementById('input-cor-medio').value = cores.medio;
        document.getElementById('input-cor-bom').value = cores.bom;
    } catch (error) {
        console.error('Erro ao carregar cores para configuração:', error);
        alert('Não foi possível carregar as configurações de cores.');
    }
}

function fecharModalConfigCoresDesempenho() {
    document.getElementById("modal-config-cores").style.display = "none";
}

async function salvarConfigCoresDesempenho() {
    const novasCores = {
        ruim: document.getElementById('input-cor-ruim').value,
        medio: document.getElementById('input-cor-medio').value,
        bom: document.getElementById('input-cor-bom').value,
    };

    try {
        const res = await fetch('/api/config/cores-desempenho', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(novasCores)
        });
        if (res.ok) {
            alert('Cores salvas com sucesso!');
            state.coresDesempenho = novasCores;
            fecharModalConfigCoresDesempenho();
            carregarEstatisticas();
        } else {
            alert('Erro ao salvar as cores.');
        }
    } catch (error) {
        console.error('Erro ao salvar configurações de cores:', error);
        alert('Erro na comunicação com o servidor ao salvar as cores.');
    }
}

async function carregarEditalVerticalizado() {
    const container = document.getElementById('edital');
    container.innerHTML = `
        <div class="edital-header">
            <h2>Progresso Geral do Edital</h2>
            <p class="edital-progresso-geral">Carregando...</p>
        </div>
        <div class="edital-container" id="edital-disciplinas-container">
            <p style="text-align:center;">Carregando disciplinas...</p>
        </div>
    `;

    if (!state.planoAtivoId) {
        container.innerHTML = '<p style="text-align:center;">Nenhum plano ativo. Ative um plano para visualizar o edital.</p>';
        return;
    }

    try {
        const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
        if (!res.ok) throw new Error('Falha ao carregar o edital.');
        const data = await res.json();

        document.querySelector('.edital-progresso-geral').textContent = `${data.progresso_geral_percent}%`;
        const disciplinasContainer = document.getElementById('edital-disciplinas-container');
        disciplinasContainer.innerHTML = '';

        data.disciplinas.forEach(disciplina => {
            const card = document.createElement('div');
            card.className = 'disciplina-card';

            let topicosHtml = '';
            disciplina.topicos.forEach(topico => {
                const tempoStr = `${topico.stats.tempo_total_min} min`;
                topicosHtml += `
                    <tr class="${topico.concluido ? 'concluido' : ''}">
                        <td class="status">
                            <input type="checkbox" ${topico.concluido ? 'checked' : ''} 
                                   onclick="salvarProgressoTopico(this, '${disciplina.nome}', ${topico.index})">
                        </td>
                        <td>${topico.nome}</td>
                        <td class="stat-col">${tempoStr}</td>
                        <td class="stat-col stat-col-acertos">${topico.stats.acertos}</td>
                        <td class="stat-col stat-col-erros">${topico.stats.erros}</td>
                        <td class="stat-col">${topico.stats.questoes}</td>
                        <td class="stat-col">${topico.stats.desempenho}%</td>
                    </tr>
                `;
            });

            card.innerHTML = `
                <div class="disciplina-header" onclick="this.nextElementSibling.style.display = this.nextElementSibling.style.display === 'block' ? 'none' : 'block'">
                    <h3>${disciplina.nome}</h3>
                    <div class="disciplina-header-stats">
                        <span class="disciplina-progresso-percent">${disciplina.progresso_percent}%</span>
                        <div class="disciplina-progresso-bar">
                            <div class="disciplina-progresso-fill" style="width: ${disciplina.progresso_percent}%;"></div>
                        </div>
                    </div>
                </div>
                <div class="topicos-content">
                    <table class="topicos-table">
                        <thead>
                            <tr>
                                <th class="status"></th>
                                <th>Tópico</th>
                                <th class="stat-col">Tempo</th>
                                <th class="stat-col"><i class="bi bi-check-circle"></i></th>
                                <th class="stat-col"><i class="bi bi-x-circle"></i></th>
                                <th class="stat-col">Total</th>
                                <th class="stat-col">%</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${topicosHtml}
                        </tbody>
                        <tfoot>
                             <tr>
                                <td colspan="2">TOTAL</td>
                                <td class="stat-col">${disciplina.stats.tempo_total_min} min</td>
                                <td class="stat-col stat-col-acertos">${disciplina.stats.acertos}</td>
                                <td class="stat-col stat-col-erros">${disciplina.stats.erros}</td>
                                <td class="stat-col">${disciplina.stats.questoes}</td>
                                <td class="stat-col">${disciplina.stats.desempenho}%</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            `;
            disciplinasContainer.appendChild(card);
        });

    } catch (error) {
        console.error('Erro ao carregar edital verticalizado:', error);
        container.innerHTML = '<p style="text-align:center; color: #e74c3c;">Erro ao carregar dados do edital.</p>';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const loginButton = document.getElementById('login-button');
    if (loginButton) {
        loginButton.addEventListener('click', login);
    }

    setupTimerEventListeners(); // <--- ADICIONE A CHAMADA DA FUNÇÃO AQUI

    document.getElementById('prev-year-btn').addEventListener('click', () => mudarAnoCalendario(-1));
    document.getElementById('next-year-btn').addEventListener('click', () => mudarAnoCalendario(1));

    const prevWeekBtn = document.getElementById('prev-week-btn');
    if (prevWeekBtn) {
        prevWeekBtn.addEventListener('click', () => mudarSemanaPlanejamento(-1));
    }


    const nextWeekBtn = document.getElementById('next-week-btn');
    if (nextWeekBtn) {
        nextWeekBtn.addEventListener('click', () => mudarSemanaPlanejamento(1));
    }

    document.querySelectorAll('.revision-tabs .tab-button').forEach(button => {
    button.addEventListener('click', function() {
        document.querySelectorAll('.revision-tabs .tab-button').forEach(btn => btn.classList.remove('active'));
        this.classList.add('active');
        const status = this.dataset.status;
        carregarRevisoesPorStatus(status);
        // A linha foi removida daqui
    });
});

    const navRevisoes = document.getElementById('nav-revisoes');
    if (navRevisoes) {
        navRevisoes.addEventListener('click', () => {
            document.querySelectorAll('.revision-tabs .tab-button').forEach(btn => btn.classList.remove('active'));
            const programadasBtn = document.querySelector('.revision-tabs .tab-button[data-status="programadas"]');
            if (programadasBtn) {
                programadasBtn.classList.add('active');
            }
            // A chamada para carregar os dados já está na função mostrarTela, então não precisa duplicar aqui
        });
    }
});

function abrirModalEstudoParaItemPlanejado(disciplina, topico, tempoEstimado, tipoEstudo = 'TEORIA') {
    abrirModalEstudo(); // Abre o modal genérico primeiro

    // ... (código existente para preencher disciplina, tópico, etc.) ...
    const disciplinaInput = document.getElementById('input-estudo-disciplina');
    let topicoInput = document.getElementById('input-estudo-topico');
    const duracaoInput = document.getElementById('input-duracao');

    disciplinaInput.value = disciplina;
    topicoInput = atualizarTopicosEstudo(disciplina, topico || disciplina);
    duracaoInput.value = tempoEstimado;

    // LINHA ADICIONADA: Define o valor do campo oculto
    document.getElementById('input-estudo-tipo').value = tipoEstudo;
}

function abrirModalEscolhaMetodo() {
    document.getElementById('modal-escolha-metodo').style.display = 'flex';
}

function fecharModalEscolhaMetodo() {
    const modal = document.getElementById('modal-escolha-metodo');
    if (modal) {
        modal.style.display = 'none';
    }
}

function iniciarWizardAutomatico() {
    abrirModalSelecaoDisciplinas();
}

async function abrirModalSelecaoDisciplinas() {
    fecharModalEscolhaMetodo();

    const modal = document.getElementById('modal-selecionar-disciplinas');
    const container = document.getElementById('disciplinas-selecao-container');
    container.innerHTML = '<p style="text-align:center; grid-column: 1 / -1;">Carregando disciplinas...</p>';

    if (!state.planoAtivoId) {
        container.innerHTML = '<p style="text-align:center; grid-column: 1 / -1; color: #e74c3c;">Nenhum plano ativo. Ative um plano para criar um planejamento automático.</p>';
        modal.style.display = 'flex';
        return;
    }

    try {
        if (!planoDetalhesCache) {
            const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
            if (!res.ok) {
                const errorData = await res.json().catch(() => ({
                    error: 'Erro desconhecido'
                }));
                throw new Error(`Falha ao carregar detalhes do plano: ${errorData.error || res.statusText}`);
            }
            planoDetalhesCache = await res.json();
        }

        container.innerHTML = '';

        if (!planoDetalhesCache.disciplinas || planoDetalhesCache.disciplinas.length === 0) {
            container.innerHTML = '<p style="text-align:center; grid-column: 1 / -1;">Nenhuma disciplina encontrada neste plano. Adicione disciplinas na aba "Disciplinas".</p>';
        } else {
            planoDetalhesCache.disciplinas.forEach(disciplina => {
                const card = document.createElement('div');
                card.className = 'disciplina-info-card';
                card.dataset.disciplinaNome = disciplina.nome;
                card.innerHTML = `
                    <h3 class="disciplina-card-title">${disciplina.nome}</h3>
                    <div style="font-size:0.9em; color:#aaa; margin-top:10px;">
                        Tópicos: ${disciplina.topicos_totais}
                    </div>
                    <input type="checkbox" style="margin-top: 15px; width: 20px; height: 20px; accent-color: #e74c3c;"
                           id="checkbox-disciplina-${disciplina.nome.replace(/\s/g, '-')}"
                           value="${disciplina.nome}">
                `;
                card.querySelector('input[type="checkbox"]').addEventListener('click', (e) => {
                    e.stopPropagation();
                    card.classList.toggle('selected', e.target.checked);
                });
                card.addEventListener('click', () => {
                    const checkbox = card.querySelector('input[type="checkbox"]');
                    checkbox.checked = !checkbox.checked;
                    card.classList.toggle('selected', checkbox.checked);
                });
                container.appendChild(card);
            });
        }
    } catch (error) {
        console.error('Erro ao carregar disciplinas para seleção:', error);
        container.innerHTML = `<p style="text-align:center; grid-column: 1 / -1; color: #e74c3c;">Erro ao carregar as disciplinas: ${error.message}.</p>`;
    }

    modal.style.display = 'flex';
}

function fecharModalSelecaoDisciplinas() {
    document.getElementById('modal-selecionar-disciplinas').style.display = 'none';
}

function proximaEtapaDefinirPesos() {
    const checkboxes = document.querySelectorAll('#disciplinas-selecao-container input[type="checkbox"]:checked');
    const disciplinasSelecionadas = Array.from(checkboxes).map(cb => cb.value);

    if (disciplinasSelecionadas.length === 0) {
        alert('Por favor, selecione pelo menos uma disciplina.');
        return;
    }

    state.disciplinasParaPlanejamento = disciplinasSelecionadas;

    fecharModalSelecaoDisciplinas();

    abrirModalDefinirPesos();
}

function abrirModalDefinirHorasDias() {
    fecharModalDefinirPesos();

    const modal = document.getElementById('modal-definir-horas-dias');
    const inputHoras = document.getElementById('inputMinutosPorDia');
    const inputNumAtividadesGeral = document.getElementById('input-num-atividades-geral');

    inputHoras.value = '';
    if (inputNumAtividadesGeral) {
        inputNumAtividadesGeral.value = '';
    }

    document.querySelectorAll('.dia-estudo-btn').forEach(btn => {
        const dia = btn.dataset.dia;
        if (['segunda', 'terca', 'quarta', 'quinta', 'sexta'].includes(dia)) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
        btn.onclick = () => btn.classList.toggle('active');
    });

    modal.style.display = 'flex';
}

function fecharModalDefinirHorasDias() {
    document.getElementById('modal-definir-horas-dias').style.display = 'none';
}


async function gerarPlanejamentoAutomatico() {
    const inputMinutosPorDia = document.getElementById("inputMinutosPorDia");
    if (!inputMinutosPorDia) {
        alert("Campo de minutos por dia não encontrado.");
        return;
    }

    const minutosDiariosAlvo = parseInt(inputMinutosPorDia.value);
    if (isNaN(minutosDiariosAlvo) || minutosDiariosAlvo <= 0) {
        alert("Digite um número válido de minutos por dia.");
        return;
    }

    const diasSelecionados = obterDiasSelecionados();
    if (diasSelecionados.length === 0) {
        alert("Selecione pelo menos um dia para estudar.");
        return;
    }

    const inputAtividadesPorDia = document.getElementById("input-num-atividades-geral");
    const numAtividadesPorDiaGeral = parseInt(inputAtividadesPorDia.value) || null;

    const disciplinasComPesos = state.disciplinasComPesos;

    if (disciplinasComPesos.length === 0) {
        alert("Nenhuma disciplina foi configurada com pesos para o planejamento.");
        return;
    }

    const btnGerar = document.querySelector('#modal-definir-horas-dias button[onclick="gerarPlanejamentoAutomatico()"]');
    if (btnGerar) {
        btnGerar.textContent = 'Gerando Planejamento...';
        btnGerar.disabled = true;
    }

    try {
        const resposta = await fetch("/api/planejamento/gerar", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                planoId: state.planoAtivoId,
                minutosDiariosAlvo: minutosDiariosAlvo,
                diasEstudo: diasSelecionados,
                disciplinasComPesos: disciplinasComPesos,
                numAtividadesPorDiaGeral: numAtividadesPorDiaGeral
            })
        });

        if (resposta.ok) {
            alert("Planejamento gerado com sucesso!");
            fecharModalDefinirHorasDias();
            mostrarTela('planejamento-semanal');
        } else {
            const erro = await resposta.json();
            alert(`Erro ao gerar planejamento: ${erro.error || 'Erro desconhecido.'}`);
        }
    } catch (error) {
        console.error("Erro ao gerar planejamento:", error);
        alert("Erro na comunicação com o servidor ao gerar o planejamento.");
    } finally {
        if (btnGerar) {
            btnGerar.textContent = 'Gerar Planejamento';
            btnGerar.disabled = false;
        }
    }
}

function obterDiasSelecionados() {
    const diasSelecionados = [];
    document.querySelectorAll('.dia-estudo-btn.active').forEach(btn => {
        diasSelecionados.push(btn.dataset.dia);
    });
    return diasSelecionados;
}

async function abrirModalDefinirPesos() {
    fecharModalSelecaoDisciplinas();

    const modal = document.getElementById('modal-definir-pesos');
    const container = document.getElementById('disciplinas-pesos-container');
    const checkboxEdital = document.getElementById('checkbox-usar-pesos-edital');

    container.innerHTML = '<p style="text-align:center; grid-column: 1 / -1; color: #aaa;">Carregando disciplinas...</p>';

    if (!state.planoAtivoId || !state.disciplinasParaPlanejamento || state.disciplinasParaPlanejamento.length === 0) {
        container.innerHTML = '<p style="text-align:center; grid-column: 1 / -1; color: #e74c3c;">Nenhuma disciplina selecionada.</p>';
        modal.style.display = 'flex';
        return;
    }

    try {
        if (!planoDetalhesCache) {
            const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
            if (!res.ok) throw new Error('Falha ao carregar detalhes do plano.');
            planoDetalhesCache = await res.json();
        }

        container.innerHTML = '';

        const currentSelectionHash = state.disciplinasParaPlanejamento.join('|');
        if (state.lastLoadedPesosSelection !== currentSelectionHash) {
            state.disciplinasComPesos = [];
            state.disciplinasParaPlanejamento.forEach(nomeDisciplina => {
                const disciplinaInfoCompleta = planoDetalhesCache.disciplinas.find(d => d.nome === nomeDisciplina);
                state.disciplinasComPesos.push({
                    nome: nomeDisciplina,
                    importancia: 50,
                    conhecimento: 50,
                    pesoEdital: disciplinaInfoCompleta?.pesoEdital || null
                });
            });
            state.lastLoadedPesosSelection = currentSelectionHash;
        }


        renderizarSlidersPesos();

    } catch (error) {
        console.error('Erro ao carregar disciplinas para definição de pesos:', error);
        container.innerHTML = '<p style="text-align:center; grid-column: 1 / -1; color: #e74c3c;">Erro ao carregar os dados das disciplinas.</p>';
    }

    modal.style.display = 'flex';
}

function fecharModalDefinirPesos() {
    document.getElementById('modal-definir-pesos').style.display = 'none';
}

function voltarParaSelecaoDisciplinas() {
    fecharModalDefinirPesos();
    abrirModalSelecaoDisciplinas();
}

function renderizarSlidersPesos() {
    const container = document.getElementById('disciplinas-pesos-container');
    container.innerHTML = '';

    state.disciplinasComPesos.forEach(disciplina => {
        const card = document.createElement('div');
        card.className = 'disciplina-info-card';
        card.innerHTML = `
            <h3 class="disciplina-card-title">${disciplina.nome}</h3>
            <div class="input-group">
                <label for="importancia-${disciplina.nome.replace(/\s/g, '-')}" style="font-size:0.9em; color:#ccc;">Importância: <span id="importancia-val-${disciplina.nome.replace(/\s/g, '-')}" style="font-weight:bold;">${disciplina.importancia}</span></label>
                <input type="range" min="0" max="100" value="${disciplina.importancia}" class="slider-importancia"
                       id="importancia-${disciplina.nome.replace(/\s/g, '-')}"
                       oninput="atualizarValorSlider('importancia', '${disciplina.nome}', this.value)">
            </div>
            <div class="input-group">
                <label for="conhecimento-${disciplina.nome.replace(/\s/g, '-')}" style="font-size:0.9em; color:#ccc;">Conhecimento: <span id="conhecimento-val-${disciplina.nome.replace(/\s/g, '-')}" style="font-weight:bold;">${disciplina.conhecimento}</span></label>
                <input type="range" min="0" max="100" value="${disciplina.conhecimento}" class="slider-conhecimento"
                       id="conhecimento-${disciplina.nome.replace(/\s/g, '-')}"
                       oninput="atualizarValorSlider('conhecimento', '${disciplina.nome}', this.value)">
            </div>
        `;
        container.appendChild(card);
    });

    const checkboxEdital = document.getElementById('checkbox-usar-pesos-edital');
    checkboxEdital.onchange = () => {
        const slidersImportancia = document.querySelectorAll('.slider-importancia');
        const slidersConhecimento = document.querySelectorAll('.slider-conhecimento');
        slidersImportancia.forEach(slider => slider.disabled = checkboxEdital.checked);
        slidersConhecimento.forEach(slider => slider.disabled = checkboxEdital.checked);

        if (checkboxEdital.checked) {
            state.disciplinasComPesos.forEach(disciplina => {
                if (disciplina.pesoEdital !== null) {
                    disciplina.importancia = disciplina.pesoEdital;
                }
            });
            renderizarSlidersPesos();
        }
    };
    document.querySelectorAll('.slider-importancia').forEach(slider => slider.disabled = checkboxEdital.checked);
    document.querySelectorAll('.slider-conhecimento').forEach(slider => slider.disabled = checkboxEdital.checked);
}



function atualizarValorSlider(tipo, nomeDisciplina, valor) {
    const discIndex = state.disciplinasComPesos.findIndex(d => d.nome === nomeDisciplina);
    if (discIndex !== -1) {
        state.disciplinasComPesos[discIndex][tipo] = parseInt(valor);
    }
    document.getElementById(`${tipo}-val-${nomeDisciplina.replace(/\s/g, '-')}`).textContent = valor;
}

function proximaEtapaDefinirTempo() {
    fecharModalDefinirPesos();
    abrirModalDefinirHorasDias();
}

function iniciarPlanejamentoManual(event) {
    event.preventDefault();
    alert('Carregando o modo de planejamento manual...');

    document.getElementById('planejamento-empty-state').style.display = 'none';
    document.getElementById('planejamento-semanal-grid').style.display = 'grid';
    document.getElementById('planejamento-actions').style.display = 'flex';

    fecharModalEscolhaMetodo();

    mostrarTela('planejamento-semanal');
    abrirModalPlanejamentoItem();
}
// --- NOVAS FUNÇÕES PARA SIMULADOS ---

async function abrirModalNovoSimulado() {
    const modal = document.getElementById('modal-novo-simulado');
    // Resetar campos
    document.getElementById('simulado-data').valueAsDate = new Date();
    document.getElementById('simulado-nome').value = '';
    document.getElementById('simulado-banca').value = '';
    document.getElementById('simulado-tempo').value = '00:00:00';
    document.getElementById('simulado-disciplinas-body').innerHTML = '';
    
    // --- LÓGICA DE AUTOCOMPLETE PARA A BANCA ---
    const bancaInput = document.getElementById('simulado-banca');
    try {
        const res = await fetch('/api/bancas');
        if (!res.ok) throw new Error('Falha ao buscar lista de bancas.');
        const bancasList = await res.json();
        // O último argumento 'true' faz a lista aparecer ao focar o campo
        setupAutocomplete(bancaInput, bancasList, null, true);
    } catch (error) {
        console.error('Erro ao carregar bancas para autocomplete:', error);
        bancaInput.placeholder = "Erro ao carregar bancas";
    }
    // --- FIM DA LÓGICA DE AUTOCOMPLETE ---

    // Pré-popula as disciplinas do plano ativo
    let disciplinasDoPlano = [];
    if (state.planoAtivoId) {
        try {
            if (!planoDetalhesCache) {
                 const res = await fetch(`/api/edital/verticalizado?t=${new Date().getTime()}`);
                 if (!res.ok) throw new Error('Falha ao carregar detalhes do plano.');
                 planoDetalhesCache = await res.json();
            }
            if (planoDetalhesCache.disciplinas) {
                disciplinasDoPlano = planoDetalhesCache.disciplinas.map(d => d.nome);
            }
        } catch (error) {
            console.error("Erro ao pré-carregar disciplinas do plano:", error);
        }
    }

    if (disciplinasDoPlano.length > 0) {
        disciplinasDoPlano.forEach(nome => adicionarLinhaDisciplinaSimulado(nome));
    } else {
        adicionarLinhaDisciplinaSimulado(); // Adiciona uma linha em branco se não houver plano/disciplinas
    }
    
    // Adiciona o listener para mudar o layout da tabela
    const estiloProvaSelect = document.getElementById('simulado-estilo');
    estiloProvaSelect.addEventListener('change', atualizarLayoutTabelaSimulado);
    // Chama a função uma vez para garantir que o layout inicial está correto
    atualizarLayoutTabelaSimulado();


    modal.style.display = 'flex';
}

function fecharModalNovoSimulado() {
    document.getElementById('modal-novo-simulado').style.display = 'none';
}

function adicionarLinhaDisciplinaSimulado(nome = '') {
    const tbody = document.getElementById('simulado-disciplinas-body');
    const tr = document.createElement('tr');
    tr.id = `sim-row-${new Date().getTime()}`;

    const estilo = document.getElementById('simulado-estilo').value;
    
    let cellsHtml = `
        <td>
            <div class="autocomplete">
                <input class="simulado-disciplina-input" placeholder="Digite a disciplina..." type="text" value="${nome}" />
            </div>
        </td>
        <td><input type="number" class="simulado-peso-input" value="1" min="0" step="0.1"></td>
        <td><input type="number" class="simulado-acertos-input" value="0" min="0"></td>
        <td><input type="number" class="simulado-erros-input" value="0" min="0"></td>
    `;

    if (estilo === 'Certo/Errado') {
        cellsHtml += `<td><input type="number" class="simulado-brancos-input" value="0" min="0"></td>`;
    }

     cellsHtml += `
        <td>
            <button onclick="this.closest('tr').remove()" style="background:none; border:none; color:#e74c3c; cursor:pointer; width:auto;">
                <i class="bi bi-trash"></i>
            </button>
        </td>
    `;

    tr.innerHTML = cellsHtml;
    tbody.appendChild(tr);

    // Configurar autocomplete para o novo input
    const disciplinaInput = tr.querySelector('.simulado-disciplina-input');
    if (planoDetalhesCache && planoDetalhesCache.disciplinas) {
        const nomesDisciplinas = planoDetalhesCache.disciplinas.map(d => d.nome).filter(Boolean);
        setupAutocomplete(disciplinaInput, nomesDisciplinas, null, true);
    }
}

// Função para atualizar o cabeçalho e as linhas da tabela
function atualizarLayoutTabelaSimulado() {
    const estilo = document.getElementById('simulado-estilo').value;
    const thead = document.getElementById('simulado-disciplinas-head');
    const tbody = document.getElementById('simulado-disciplinas-body');

    // Salva os dados atuais antes de redesenhar
    const dadosAtuais = [];
    tbody.querySelectorAll('tr').forEach(row => {
        dadosAtuais.push({
            nome: row.querySelector('.simulado-disciplina-input')?.value || '',
            peso: row.querySelector('.simulado-peso-input')?.value || '1',
            acertos: row.querySelector('.simulado-acertos-input')?.value || '0',
            erros: row.querySelector('.simulado-erros-input')?.value || '0',
            brancos: row.querySelector('.simulado-brancos-input')?.value || '0'
        });
    });

    // Limpa a tabela
    thead.innerHTML = '';
    tbody.innerHTML = '';

    // Cria o novo cabeçalho
    let headerHtml = '<tr><th>Disciplina</th><th style="width: 80px;">Peso</th><th style="width: 80px;" title="Acertos">✔</th><th style="width: 80px;" title="Erros">✖</th>';
    if (estilo === 'Certo/Errado') {
        headerHtml += '<th style="width: 80px;" title="Em Branco">-</th>';
    }
    headerHtml += '<th style="width: 50px;"></th></tr>';
    thead.innerHTML = headerHtml;
    
    // Recria as linhas com a nova estrutura
    dadosAtuais.forEach(dado => {
        const tr = document.createElement('tr');
        let cellsHtml = `
            <td>
                <div class="autocomplete">
                    <input class="simulado-disciplina-input" placeholder="Digite a disciplina..." type="text" value="${dado.nome}" />
                </div>
            </td>
            <td><input type="number" class="simulado-peso-input" value="${dado.peso}" min="0" step="0.1"></td>
            <td><input type="number" class="simulado-acertos-input" value="${dado.acertos}" min="0"></td>
            <td><input type="number" class="simulado-erros-input" value="${dado.erros}" min="0"></td>
        `;

        if (estilo === 'Certo/Errado') {
            cellsHtml += `<td><input type="number" class="simulado-brancos-input" value="${dado.brancos}" min="0"></td>`;
        }

        cellsHtml += `
            <td>
                <button onclick="this.closest('tr').remove()" style="background:none; border:none; color:#e74c3c; cursor:pointer; width:auto;">
                    <i class="bi bi-trash"></i>
                </button>
            </td>
        `;
        tr.innerHTML = cellsHtml;
        tbody.appendChild(tr);
        
        // Reconfigura o autocomplete para a linha recriada
        const disciplinaInput = tr.querySelector('.simulado-disciplina-input');
        if (planoDetalhesCache && planoDetalhesCache.disciplinas) {
            const nomesDisciplinas = planoDetalhesCache.disciplinas.map(d => d.nome).filter(Boolean);
            setupAutocomplete(disciplinaInput, nomesDisciplinas, null, true);
        }
    });
}


async function salvarNovoSimulado() {
    const simulado = {
        date: document.getElementById('simulado-data').value,
        name: document.getElementById('simulado-nome').value.trim(),
        style: document.getElementById('simulado-estilo').value.trim(),
        examBoard: document.getElementById('simulado-banca').value.trim(),
        timeSpent: document.getElementById('simulado-tempo').value,
        subjects: []
    };

    if (!simulado.name || !simulado.date) {
        alert('Por favor, preencha o nome e a data do simulado.');
        return;
    }

    const subjectRows = document.querySelectorAll('#simulado-disciplinas-body tr');
    if (subjectRows.length === 0) {
        alert('Adicione pelo menos uma disciplina ao simulado.');
        return;
    }

    subjectRows.forEach(row => {
        const disciplinaNome = row.querySelector('.simulado-disciplina-input').value.trim();
        if (disciplinaNome) {
            const brancosInput = row.querySelector('.simulado-brancos-input');
            simulado.subjects.push({
                name: disciplinaNome,
                weight: parseFloat(row.querySelector('.simulado-peso-input').value) || 1,
                correct: parseInt(row.querySelector('.simulado-acertos-input').value) || 0,
                incorrect: parseInt(row.querySelector('.simulado-erros-input').value) || 0,
                blank: brancosInput ? parseInt(brancosInput.value) : 0,
            });
        }
    });
    
    if(simulado.subjects.length === 0){
        alert('Preencha os dados de pelo menos uma disciplina.');
        return;
    }

    try {
        const res = await fetch('/api/simulados/criar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(simulado)
        });

        if (res.ok) {
            alert('Simulado salvo com sucesso!');
            fecharModalNovoSimulado();
            carregarSimulados();
        } else {
            const erro = await res.json();
            throw new Error(erro.error || 'Falha ao salvar o simulado.');
        }
    } catch (error) {
        console.error('Erro ao salvar simulado:', error);
        alert(`Não foi possível salvar: ${error.message}`);
    }
}

async function carregarSimulados() {
    const container = document.getElementById('lista-simulados-container');
    const totalSimuladosEl = document.getElementById('total-simulados');
    const ultimoSimuladoStatsEl = document.getElementById('ultimo-simulado-stats');
    const ultimoSimuladoDetailsEl = document.getElementById('ultimo-simulado-details');
    
    container.innerHTML = '<p>Carregando simulados...</p>';

    try {
        const res = await fetch('/api/simulados');
        if (!res.ok) throw new Error('Falha ao carregar simulados.');
        const simulados = await res.json();
        
        totalSimuladosEl.textContent = simulados.length;

        if (simulados.length === 0) {
            container.innerHTML = '<p>Nenhum simulado realizado ainda.</p>';
            ultimoSimuladoStatsEl.textContent = '--%';
            ultimoSimuladoDetailsEl.textContent = '-- acertos / -- erros';
            if(chartDesempenhoGeralSimuladosInstance) chartDesempenhoGeralSimuladosInstance.destroy();
            return;
        }

        container.innerHTML = ''; // Limpa o container
        
        // Renderiza a lista de simulados
        simulados.forEach(sim => {
            let totalCorrect = 0;
            let totalIncorrect = 0;
            let totalBlank = 0;
            sim.subjects.forEach(sub => {
                totalCorrect += sub.correct;
                totalIncorrect += sub.incorrect;
                totalBlank += sub.blank;
            });
            const totalQuestions = totalCorrect + totalIncorrect + totalBlank;
            const performance = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
            
            const dataObj = new Date(sim.date + 'T00:00:00');
            const dataFormatada = dataObj.toLocaleDateString('pt-BR');

            const item = document.createElement('div');
            item.className = 'timeline-item'; // Reutilizando um estilo existente
            item.innerHTML = `
                <div class="timeline-item-info">
                    <div class="disciplina">${sim.name}</div>
                    <div class="topico">${dataFormatada} - ${sim.style}</div>
                </div>
                <div class="timeline-item-stats">
                    <div class="stat"><i class="bi bi-clock"></i> ${sim.timeSpent || '--:--:--'}</div>
                    <div class="stat green">${totalCorrect}</div>
                    <div class="stat red">${totalIncorrect}</div>
                    <div class="stat">${totalBlank}</div>
                    <div class="stat"><span class="desempenho-badge-hist" style="background-color: #3498db;">${performance}%</span></div>
                </div>
                <div class="timeline-item-actions">
                    <button onclick="alert('Visualização de detalhes em desenvolvimento.')" title="Ver Detalhes"><i class="bi bi-eye"></i></button>
                    <button onclick="alert('Edição em desenvolvimento.')" title="Editar"><i class="bi bi-pencil"></i></button>
                    <button onclick="removerSimulado('${sim.id}')" title="Remover"><i class="bi bi-trash"></i></button>
                </div>
            `;
            container.appendChild(item);
        });
        
        // Atualiza as estatísticas do último simulado (o primeiro da lista ordenada)
        const ultimoSimulado = simulados[0];
        let ultimoCorrect = 0;
        let ultimoIncorrect = 0;
        let ultimoBlank = 0;
        ultimoSimulado.subjects.forEach(sub => {
            ultimoCorrect += sub.correct;
            ultimoIncorrect += sub.incorrect;
            ultimoBlank += sub.blank;
        });
        const ultimoTotal = ultimoCorrect + ultimoIncorrect + ultimoBlank;
        const ultimoPerformance = ultimoTotal > 0 ? Math.round((ultimoCorrect / ultimoTotal) * 100) : 0;

        ultimoSimuladoStatsEl.textContent = `${ultimoPerformance}%`;
        ultimoSimuladoDetailsEl.textContent = `${ultimoCorrect} acertos / ${ultimoIncorrect} erros`;
        
        // Renderiza o gráfico de desempenho geral
        renderDesempenhoGeralSimuladosChart(simulados);

    } catch (error) {
        console.error('Erro ao carregar simulados:', error);
        container.innerHTML = '<p style="color: #e74c3c;">Erro ao carregar os simulados.</p>';
    }
}

async function removerSimulado(simuladoId) {
    mostrarConfirmacao(
        'Tem certeza de que deseja remover este simulado permanentemente?',
        async () => {
            try {
                const res = await fetch(`/api/simulados/remover/${simuladoId}`, {
                    method: 'DELETE'
                });

                if (!res.ok) {
                    const errorText = await res.text();
                    throw new Error(`Falha no servidor: ${errorText}`);
                }
                
                alert('Simulado removido com sucesso!');
                await carregarSimulados();

            } catch (error) {
                console.error('Erro ao remover simulado:', error);
                alert(`Não foi possível remover o simulado.`);
            }
        }
    );
}

function updateTimerDisplays() {
    const formattedTime = formatarTempo(state.timerSeconds);
    const mainDisplay = document.getElementById('global-timer-display');
    const minimizedDisplay = document.getElementById('minimized-timer-time');

    if (mainDisplay) mainDisplay.textContent = formattedTime;
    if (minimizedDisplay) minimizedDisplay.textContent = formattedTime;
}

function setupTimerEventListeners() {
    // Botões do modal principal
    const mainPlayPauseBtn = document.getElementById('timer-play-pause-btn');
    const mainStopBtn = document.getElementById('timer-stop-btn');
    const minimizeBtn = document.getElementById('timer-minimize-btn');

    // Botões do widget minimizado
    const widgetPlayPauseBtn = document.getElementById('widget-play-pause-btn');
    const widgetStopBtn = document.getElementById('widget-stop-btn');
    const maximizeBtn = document.getElementById('widget-maximize-btn');

    // Ação unificada de Play/Pause
    const togglePlayPause = () => {
        state.isTimerRunning = !state.isTimerRunning;
        updateTimerUI(); // Atualiza os ícones e cores
        if (state.isTimerRunning) {
            state.timerInterval = setInterval(() => {
                state.timerSeconds++;
                updateTimerDisplays(); // Atualiza os displays de tempo
            }, 1000);
        } else {
            clearInterval(state.timerInterval);
        }
    };

    if (mainPlayPauseBtn) mainPlayPauseBtn.onclick = togglePlayPause;
    if (widgetPlayPauseBtn) widgetPlayPauseBtn.onclick = togglePlayPause;

    if (mainStopBtn) mainStopBtn.onclick = pararESalvarTimer;
    if (widgetStopBtn) widgetStopBtn.onclick = pararESalvarTimer;

    if (minimizeBtn) minimizeBtn.onclick = minimizarTimer;
    if (maximizeBtn) maximizeBtn.onclick = maximizarTimer;
}
function minimizarTimer() {
    document.getElementById('global-timer-overlay').classList.remove('active');
    document.getElementById('minimized-timer-widget').classList.add('active');
}

function maximizarTimer() {
    document.getElementById('global-timer-overlay').classList.add('active');
    document.getElementById('minimized-timer-widget').classList.remove('active');
}

function updateTimerUI() {
    const playPauseBtn = document.getElementById('timer-play-pause-btn');
    if (!playPauseBtn) return;

    const playIcon = '<i class="bi bi-play-fill"></i>';
    const pauseIcon = '<i class="bi bi-pause-fill"></i>';

    playPauseBtn.innerHTML = state.isTimerRunning ? pauseIcon : playIcon;
    // Muda a cor do botão: vermelho para iniciar, amarelo para pausar
    playPauseBtn.style.backgroundColor = state.isTimerRunning ? '#f1c40f' : '#e74c3c';
}

function formatarTempo(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return [hours, minutes, seconds]
        .map(v => v.toString().padStart(2, '0'))
        .join(':');
}

function abrirTimerGlobal(disciplina = null, topico = null) {
    const overlay = document.getElementById('global-timer-overlay');
    const activityLabel = document.getElementById('global-timer-activity');
    const display = document.getElementById('global-timer-display');
    
    // Verifica se os elementos essenciais existem
    if (!overlay || !activityLabel || !display) {
        console.error('Elementos do cronômetro não encontrados no HTML. Verifique os IDs.');
        alert('Erro ao abrir o cronômetro. Verifique o console para mais detalhes.');
        return;
    }
    
    clearInterval(state.timerInterval);
    state.timerSeconds = 0;
    state.isTimerRunning = false;
    display.textContent = '00:00:00';
    updateTimerUI();
    
    if (disciplina) {
        state.timerCurrentActivity.disciplina = disciplina;
        state.timerCurrentActivity.topico = topico || '';
        activityLabel.textContent = `Estudando: ${disciplina} ${topico ? `- ${topico}`: ''}`;
    } else {
        state.timerCurrentActivity = { disciplina: '', topico: '' };
        activityLabel.textContent = 'Cronômetro de Estudo';
    }
    
      overlay.classList.add('active');
}

function fecharTimerGlobal() {
    const overlay = document.getElementById('global-timer-overlay');
    if (state.isTimerRunning) {
        mostrarConfirmacao("Deseja fechar o cronômetro? O tempo será perdido.", () => {
            clearInterval(state.timerInterval);
            state.isTimerRunning = false;
            overlay.classList.remove('active'); // <-- Linha que faltava
        });
    } else {
         overlay.classList.remove('active');
    }
}

function pararESalvarTimer() {
    const tempoTotalMinutos = Math.round(state.timerSeconds / 60);
    clearInterval(state.timerInterval);

    const options = {
        minutes: tempoTotalMinutos > 0 ? tempoTotalMinutos : 1,
        disciplina: state.timerCurrentActivity.disciplina,
        topico: state.timerCurrentActivity.topico
    };

    state.isTimerRunning = false;
    document.getElementById('global-timer-overlay').classList.remove('active');

    abrirModalEstudo(options);
}

function iniciarEstudoAPartirDoPlanejamento(disciplina, topico) {
    mostrarConfirmacao(`Deseja iniciar o cronômetro para: ${disciplina} ${topico ? `- ${topico}` : ''}?`, () => {
        abrirTimerGlobal(disciplina, topico);
    });
}

function renderDesempenhoGeralSimuladosChart(simulados) {
    const ctx = document.getElementById('desempenho-geral-simulados-chart');
    if (!ctx) return;
    const chartContext = ctx.getContext('2d');

    if (chartDesempenhoGeralSimuladosInstance) {
        chartDesempenhoGeralSimuladosInstance.destroy();
    }
    
    // Inverte a ordem para mostrar do mais antigo para o mais recente no gráfico
    const simuladosOrdenados = [...simulados].reverse();

    const labels = simuladosOrdenados.map(s => s.name.substring(0, 15)); // Nomes curtos
    const dataPoints = simuladosOrdenados.map(sim => {
        let totalCorrect = 0;
        let totalQuestions = 0;
        sim.subjects.forEach(sub => {
            totalCorrect += sub.correct;
            totalQuestions += (sub.correct + sub.incorrect + sub.blank);
        });
        return totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
    });

    chartDesempenhoGeralSimuladosInstance = new Chart(chartContext, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Desempenho (%)',
                data: dataPoints,
                borderColor: '#2ecc71',
                backgroundColor: 'rgba(46, 204, 113, 0.2)',
                fill: true,
                tension: 0.3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        title: (tooltipItems) => {
                           const index = tooltipItems[0].dataIndex;
                           return simuladosOrdenados[index].name;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    ticks: { color: '#ccc' },
                    grid: { color: '#333' }
                },
                x: {
                    ticks: { color: '#ccc' },
                    grid: { color: '#333' }
                }
            }
        }
    });
}