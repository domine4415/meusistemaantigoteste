from flask import Flask, request, jsonify, send_from_directory
import os
import json
from datetime import datetime, timedelta # Certifique-se que timedelta está importado
import uuid
from urllib.parse import unquote
import random

# --- Configuração Inicial ---
app = Flask(__name__, static_url_path='', static_folder='.')
DATA_DIR = 'data'
os.makedirs(DATA_DIR, exist_ok=True)

# Funções auxiliares
def read_json(file_name, default_value=None):
    if default_value is None:
        default_value = []
    path = os.path.join(DATA_DIR, file_name)
    if not os.path.exists(path):
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(default_value, f, indent=2, ensure_ascii=False)
        return default_value
    try:
        with open(path, 'r', encoding='utf-8') as f:
            content = f.read()
            if not content:
                return default_value
            return json.loads(content)
    except (json.JSONDecodeError, IOError):
        print(f"Erro ao ler ou decodificar {file_name}. Retornando valor padrão.")
        return default_value

def write_json(file_name, data):
    path = os.path.join(DATA_DIR, file_name)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

def calcular_proxima_revisao(nivel_srs_atual, acertos, erros):
    """
    Calcula a data da próxima revisão com base no desempenho e no nível SRS atual.
    Retorna uma tupla: (novo_nivel_srs, data_proxima_revisao).
    """
    hoje = datetime.now().date()
    total_questoes = acertos + erros
    desempenho = (acertos / total_questoes) if total_questoes > 0 else 0

    novo_nivel_srs = nivel_srs_atual

    # Regras do Sistema de Repetição Espaçada (SRS)
    # Ajustado para que o nível SRS seja o intervalo em dias, com mínimo de 1 ou 2
    if desempenho < 0.60:
        # Desempenho ruim: revisar amanhã, reseta o progresso ou mantém intervalo mínimo
        novo_nivel_srs = 1 # Revisa em 1 dia
        intervalo_dias = 1
    elif desempenho < 0.85:
        # Desempenho médio: aumenta um pouco o intervalo, mas não dobra.
        novo_nivel_srs = max(2, nivel_srs_atual + 1)
        intervalo_dias = novo_nivel_srs
    else:
        # Bom desempenho: avança de nível, aumenta exponencialmente o intervalo.
        novo_nivel_srs += 1
        # Usar uma progressão como 1, 2, 4, 8, 16... ou 1, 3, 7, 15...
        # Aqui, vamos usar 2^nivel_srs para um crescimento mais rápido
        intervalo_dias = 2 ** (novo_nivel_srs -1)
        if novo_nivel_srs == 1: intervalo_dias = 1 # Nível 1, 1 dia
        elif novo_nivel_srs == 2: intervalo_dias = 2 # Nível 2, 2 dias
        elif novo_nivel_srs == 3: intervalo_dias = 4 # Nível 3, 4 dias (2^2)
        elif novo_nivel_srs == 4: intervalo_dias = 8 # Nível 4, 8 dias (2^3)


    # Limita o intervalo máximo para não agendar revisões para anos no futuro.
    intervalo_dias = min(intervalo_dias, 90) # Ex: máximo de 3 meses
    
    data_proxima_revisao = hoje + timedelta(days=intervalo_dias)
    return novo_nivel_srs, data_proxima_revisao.isoformat()

def initialize_data_files():
    read_json('users.json', default_value=[{"username": "aluno", "password": "123"}])
    read_json('planos.json', default_value={"aluno": []})
    read_json('catalogo_planos.json', default_value=[])
    read_json('config_usuario.json', default_value={"aluno": {"plano_ativo_id": None}})
    
    bancas_data = read_json('bancas.json', default_value=[])
    if not bancas_data:
        lista_bancas = [
            "Fundação Getúlio Vargas (FGV)", "Cebraspe (Cespe)", "Fundação Carlos Chagas (FCC)",
            "Fundação Cesgranrio", "Instituto AOCP", "Instituto Brasileiro de Formação e Capacitação (IBFC)",
            "Consulplan", "Idecan", "Fundação Vunesp", "Faurgs (UFRGS)", "Fauel (UEL)", "Acafe",
            "IBADE", "IBAM", "Instituto Quadrix", "Selecon", "Instituto Mais", "Objetiva Concursos",
            "Consulpam", "IADES", "IBGP"
        ]
        write_json('bancas.json', sorted(lista_bancas))


    planos_detalhes_data = read_json('planos_detalhes.json', default_value={})
    
    # Exemplo de inicialização para um plano específico com a nova estrutura de planejamento_detalhado
    if "plano_teste" not in planos_detalhes_data:
        planos_detalhes_data["plano_teste"] = {
            "nome": "Plano de Estudo Teste",
            "disciplinas": [
                {"nome": "Matemática", "topicos": ["Álgebra", "Geometria", "Cálculo"]},
                {"nome": "Português", "topicos": ["Gramática", "Interpretação de Texto", "Redação"]},
                {"nome": "Biologia", "topicos": ["Citologia", "Genética", "Ecologia"]},
            ],
            "planejamento_detalhado": []
        }
        write_json('planos_detalhes.json', planos_detalhes_data)
    else:
        # Garante que planos existentes tenham a chave 'planejamento_detalhado'
        for plano_id, detalhes in planos_detalhes_data.items():
            if 'planejamento_detalhado' not in detalhes:
                detalhes['planejamento_detalhado'] = []
            if 'planejamento_semanal' in detalhes:
                 del detalhes['planejamento_semanal'] # Remove campo antigo
        write_json('planos_detalhes.json', planos_detalhes_data)

    read_json('sessoes_estudo.json', default_value=[])
    read_json('questoes.json', default_value=[])
    read_json('lembretes.json', default_value=[]) # Lembretes gerais, separados de revisões SRS
    read_json('progresso_usuario.json', default_value={"aluno": {}})
    
    metas_semana_data = read_json('metas_semana.json', default_value={})
    if 'aluno' not in metas_semana_data:
        metas_semana_data['aluno'] = {
            "meta_tempo_minutos": 0,
            "meta_questoes": 0,
            "data_definicao_meta": None
        }
        write_json('metas_semana.json', metas_semana_data)
    
    cores_desempenho = read_json('cores_desempenho.json', default_value={})
    if not cores_desempenho:
        cores_desempenho = {
            "ruim": "#e74c3c",
            "medio": "#f1c40f",
            "bom": "#2ecc71"
        }
        write_json('cores_desempenho.json', cores_desempenho)

    read_json('simulados.json', default_value=[])

initialize_data_files()

def get_topic_performance(disciplina_nome, topico_nome, logs):
    """Filtra os logs e retorna o percentual de desempenho para um tópico."""
    total_acertos = 0
    total_erros = 0
    for log in logs:
        # Verifica se o log é da disciplina e tópico corretos
        if log.get('disciplina') == disciplina_nome and log.get('topico') == topico_nome:
            total_acertos += log.get('acertos', 0)
            total_erros += log.get('erros', 0)
    
    total_questoes = total_acertos + total_erros
    if total_questoes == 0:
        return -1 # Retorna -1 para indicar que não há dados de questões para o tópico
    
    return (total_acertos / total_questoes) * 100

def get_user_total_study_data_for_week(start_datetime_str):
    sessoes = read_json('sessoes_estudo.json')
    questoes = read_json('questoes.json')

    total_minutos_estudados_periodo = 0
    total_questoes_resolvidas_periodo = 0

    if not start_datetime_str:
        return {"minutos_estudados": 0, "questoes_resolvidas": 0}

    try:
        start_datetime_obj = datetime.fromisoformat(start_datetime_str)
    except ValueError:
        # Se a data de início for inválida, retorna zero para os totais
        return {"minutos_estudados": 0, "questoes_resolvidas": 0}
    
    for sessao in sessoes:
        try:
            if 'data' in sessao and isinstance(sessao['data'], str):
                sessao_datetime_obj = datetime.fromisoformat(sessao['data'])
                if sessao_datetime_obj >= start_datetime_obj:
                    total_minutos_estudados_periodo += sessao.get('duracao_minutos', 0)
        except (ValueError, KeyError):
            print(f"Erro ao processar sessão de estudo: {sessao}")
            continue

    for questao in questoes:
        try:
            if 'data' in questao and isinstance(questao['data'], str):
                questao_datetime_obj = datetime.fromisoformat(questao['data'])
                if questao_datetime_obj >= start_datetime_obj:
                    total_questoes_resolvidas_periodo += (questao.get('acertos', 0) + questao.get('erros', 0))
        except (ValueError, KeyError):
            print(f"Erro ao processar item de questão: {questao}")
            continue
            
    return {
        "minutos_estudados": total_minutos_estudados_periodo,
        "questoes_resolvidas": total_questoes_resolvidas_periodo
    }

# --- Rota para Bancas ---
@app.route('/api/bancas', methods=['GET'])
def get_bancas():
    """
    Recupera a lista de bancas de concurso.
    """
    bancas = read_json('bancas.json')
    return jsonify(bancas)

# --- Rotas Principais ---
@app.route('/')
def home():
    return send_from_directory('.', 'index.html')
@app.route('/api/test_revisoes_route')
def test_revisoes_route():
    return jsonify({"message": "Rota de teste de revisões funcionando!"}), 200


@app.route('/api/users', methods=['GET'])
def get_users():
    return jsonify(read_json('users.json'))

@app.route('/api/registrar-estudo', methods=['POST'])
def registrar_estudo():
    dados_estudo = request.json
    utilizador_atual = 'aluno'
    
    disciplina_nome = dados_estudo.get("disciplina")
    topico_nome = dados_estudo.get("topico_nome")
    duracao_minutos = dados_estudo.get("duracao_minutos", 0)
    acertos = dados_estudo.get("acertos", 0)
    erros = dados_estudo.get("erros", 0)
    data_str = dados_estudo.get("data_selecionada")
    # --- NOVA LINHA: Recebe o tipo de estudo do frontend ---
    tipo_estudo = dados_estudo.get("tipo_estudo", "TEORIA") # Usa 'TEORIA' como padrão

    if not disciplina_nome:
        return jsonify({"error": "Disciplina é obrigatória"}), 400

    if data_str:
        selected_date = datetime.strptime(data_str, '%Y-%m-%d').date()
        final_datetime = datetime.combine(selected_date, datetime.now().time())
    else:
        final_datetime = datetime.now()
    timestamp_iso = final_datetime.isoformat()

    # Salva a atividade no log geral
    log_atividades = read_json('log_atividades.json', default_value=[])
    nova_atividade = {
        "id": str(uuid.uuid4()), "data": timestamp_iso, "disciplina": disciplina_nome,
        "topico": topico_nome, "duracao_minutos": duracao_minutos,
        "acertos": acertos, "erros": erros,
        "tipo_estudo": tipo_estudo  # --- NOVA LINHA: Adiciona o tipo ao log ---
    }
    log_atividades.insert(0, nova_atividade)
    write_json('log_atividades.json', log_atividades)

    # ... (o resto da função permanece exatamente o mesmo) ...

    # Salva dados para as barras de progresso (metas da semana)
    if duracao_minutos > 0:
        sessoes_estudo = read_json('sessoes_estudo.json', default_value=[])
        sessoes_estudo.append({
            "id": str(uuid.uuid4()),
            "data": timestamp_iso,
            "disciplina": disciplina_nome,
            "topico": topico_nome,
            "duracao_minutos": duracao_minutos
        })
        write_json('sessoes_estudo.json', sessoes_estudo)

    if acertos > 0 or erros > 0:
        questoes = read_json('questoes.json', default_value=[])
        questoes.append({
            "id": str(uuid.uuid4()),
            "data": timestamp_iso,
            "disciplina": disciplina_nome,
            "topico": topico_nome,
            "acertos": acertos,
            "erros": erros
        })
        write_json('questoes.json', questoes)

    # Lógica de atualização de progresso (SRS) e planejamento (concluir/agendar revisão)
    if topico_nome:
        config = read_json('config_usuario.json')
        plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

        if plano_ativo_id:
            planos_detalhes = read_json('planos_detalhes.json')
            disciplinas_plano = planos_detalhes.get(plano_ativo_id, {}).get('disciplinas', [])
            
            topico_index = -1
            disciplina_encontrada = next((d for d in disciplinas_plano if d.get('nome') == disciplina_nome), None)
            
            if disciplina_encontrada:
                try:
                    topico_index = disciplina_encontrada['topicos'].index(topico_nome)
                except ValueError:
                    pass
            
            if topico_index != -1:
                progresso = read_json('progresso_usuario.json')
                prog_plano = progresso.setdefault(utilizador_atual, {}).setdefault(plano_ativo_id, {})
                prog_disciplina = prog_plano.setdefault(disciplina_nome, {})
                topico_prog_atual = prog_disciplina.get(str(topico_index), {"nivel_srs": 0, "proxima_revisao": None, "data_conclusao": None})
                
                novo_nivel, proxima_revisao_str = calcular_proxima_revisao(topico_prog_atual['nivel_srs'], acertos, erros)
                
                prog_disciplina[str(topico_index)] = {
                    "nivel_srs": novo_nivel,
                    "data_ultima_revisao": final_datetime.date().isoformat(),
                    "proxima_revisao": proxima_revisao_str,
                    "data_conclusao": topico_prog_atual.get('data_conclusao') or final_datetime.isoformat()
                }
                write_json('progresso_usuario.json', progresso)

                planos_detalhes = read_json('planos_detalhes.json', default_value={})
                plano_detalhes_atual = planos_detalhes.get(plano_ativo_id, {})
                planejamento_existente = plano_detalhes_atual.get('planejamento_detalhado', [])
                
                for dia_planejado in planejamento_existente:
                    if dia_planejado['data'] == final_datetime.date().isoformat():
                        for item_plano in dia_planejado.get('itens', []):
                            if (item_plano.get('disciplina') == disciplina_nome and 
                                item_plano.get('topico') == topico_nome and 
                                item_plano.get('status') == 'planejado'):
                                item_plano['status'] = 'concluido'
                                break 
                
                novo_planejamento_filtrado = []
                hoje_date = datetime.now().date() 

                for dia_planejado in planejamento_existente:
                    data_dia = datetime.strptime(dia_planejado['data'], '%Y-%m-%d').date()
                    
                    itens_filtrados_do_dia = []
                    for item_plano in dia_planejado.get('itens', []):
                        is_current_topic_revision = (item_plano.get('disciplina') == disciplina_nome and 
                                                    item_plano.get('topico') == topico_nome and 
                                                    item_plano.get('tipo_estudo') == 'REVISAO')
                        
                        is_current_topic_theory = (item_plano.get('disciplina') == disciplina_nome and 
                                                   item_plano.get('topico') == topico_nome and 
                                                   item_plano.get('tipo_estudo') == 'TEORIA')

                        if is_current_topic_revision and data_dia >= hoje_date and item_plano.get('status') == 'planejado':
                            continue
                        
                        if is_current_topic_theory and data_dia >= hoje_date and item_plano.get('status') == 'planejado':
                            continue 

                        itens_filtrados_do_dia.append(item_plano)
                    
                    if itens_filtrados_do_dia:
                        dia_planejado['itens'] = itens_filtrados_do_dia
                        novo_planejamento_filtrado.append(dia_planejado)

                planejamento_existente = novo_planejamento_filtrado
                
                desempenho_revisao_calculo = get_topic_performance(disciplina_nome, topico_nome, log_atividades)
                if desempenho_revisao_calculo < 0: tempo_necessario_revisao = 30
                elif desempenho_revisao_calculo < 50: tempo_necessario_revisao = 55
                elif desempenho_revisao_calculo < 75: tempo_necessario_revisao = 40
                elif desempenho_revisao_calculo < 90: tempo_necessario_revisao = 25
                else: tempo_necessario_revisao = 15

                nova_revisao_obj = {
                    "id": str(uuid.uuid4()),
                    "disciplina": disciplina_nome, "topico": topico_nome, 
                    "tempo_estimado_minutos": tempo_necessario_revisao, "status": "planejado", "tipo_estudo": "REVISAO"
                }
                
                data_proxima_revisao_obj = datetime.strptime(proxima_revisao_str, '%Y-%m-%d').date()
                dia_da_revisao_encontrado_para_adicionar = False
                for dia_planejado_item in planejamento_existente:
                    if dia_planejado_item['data'] == proxima_revisao_str:
                        dia_planejado_item['itens'].append(nova_revisao_obj)
                        dia_da_revisao_encontrado_para_adicionar = True
                        break
                
                if not dia_da_revisao_encontrado_para_adicionar:
                    map_weekday_para_nome_dia = {0: "segunda", 1: "terca", 2: "quarta", 3: "quinta", 4: "sexta", 5: "sabado", 6: "domingo"}
                    dia_semana_nome = map_weekday_para_nome_dia.get(data_proxima_revisao_obj.weekday(), "desconhecido")

                    novo_dia = {
                        "data": proxima_revisao_str,
                        "dia_semana": dia_semana_nome, 
                        "itens": [nova_revisao_obj]
                    }
                    planejamento_existente.append(novo_dia)
                
                planejamento_existente.sort(key=lambda x: x['data'])
                planos_detalhes[plano_ativo_id]['planejamento_detalhado'] = planejamento_existente
                write_json('planos_detalhes.json', planos_detalhes)
                        
    return jsonify({"status": "estudo registrado com sucesso"})
    
@app.route('/api/disciplinas/editar', methods=['POST'])
def editar_disciplina():
    dados = request.json
    plano_id = dados.get('planoId')
    nome_original = dados.get('nomeOriginal')
    novo_nome = dados.get('novoNome')
    novos_topicos = dados.get('novosTopicos')

    planos_detalhes = read_json('planos_detalhes.json')

    if plano_id not in planos_detalhes:
        return jsonify({"error": "Plano não encontrado"}), 404

    # Encontra a disciplina e a atualiza
    disciplina_encontrada = False
    for disciplina in planos_detalhes[plano_id].get('disciplinas', []):
        if disciplina.get('nome') == nome_original:
            disciplina['nome'] = novo_nome
            disciplina['topicos'] = novos_topicos
            disciplina_encontrada = True
            break
    
    if not disciplina_encontrada:
        return jsonify({"error": "Disciplina original não encontrada"}), 404
    
    write_json('planos_detalhes.json', planos_detalhes)

    # Se o nome da disciplina mudou, precisamos atualizar em todos os outros arquivos
    if nome_original != novo_nome:
        # Atualiza progresso_usuario.json
        progresso = read_json('progresso_usuario.json')
        if plano_id in progresso.get('aluno', {}) and nome_original in progresso['aluno'][plano_id]:
            progresso['aluno'][plano_id][novo_nome] = progresso['aluno'][plano_id].pop(nome_original)
            write_json('progresso_usuario.json', progresso)
        
        # Atualiza log_atividades.json, sessoes_estudo.json e questoes.json
        for filename in ['log_atividades.json', 'sessoes_estudo.json', 'questoes.json']:
            logs = read_json(filename)
            for log in logs:
                if log.get('disciplina') == nome_original:
                    log['disciplina'] = novo_nome
            write_json(filename, logs)

        # Atualiza o planejamento_detalhado para refletir o novo nome da disciplina
        planejamento_detalhado = planos_detalhes[plano_id].get('planejamento_detalhado', [])
        for dia_planejado in planejamento_detalhado:
            for item in dia_planejado.get('itens', []):
                if item.get('disciplina') == nome_original:
                    item['disciplina'] = novo_nome
        write_json('planos_detalhes.json', planos_detalhes)


    return jsonify({"status": "ok"}), 200

@app.route('/api/dashboard', methods=['GET'])
def get_dashboard_data():
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')
    
    total_topicos_plano = 0
    topicos_concluidos_count = 0

    if plano_ativo_id:
        planos_detalhes = read_json('planos_detalhes.json', default_value={})
        disciplinas_info = planos_detalhes.get(plano_ativo_id, {}).get('disciplinas', [])
        total_topicos_plano = sum(len(d.get('topicos', [])) for d in disciplinas_info)

        progresso = read_json('progresso_usuario.json', default_value={})
        progresso_plano = progresso.get(utilizador_atual, {}).get(plano_ativo_id, {})
        topicos_concluidos_count = sum(len([idx for idx, data in topics.items() if data.get('data_conclusao')]) for topics in progresso_plano.values())
        
    progresso_edital = round((topicos_concluidos_count / total_topicos_plano) * 100) if total_topicos_plano > 0 else 0
    
    # Todas as estatísticas agora vêm do log_atividades para consistência
    log_atividades = read_json('log_atividades.json')
    
    total_minutos = sum(s.get('duracao_minutos', 0) for s in log_atividades)
    horas = total_minutos // 60
    minutos = total_minutos % 60
    tempo_total_formatado = f"{horas}h{minutos:02d}min"
    
    total_acertos = sum(q.get('acertos', 0) for q in log_atividades)
    total_erros = sum(q.get('erros', 0) for q in log_atividades)
    total_questoes = total_acertos + total_erros
    desempenho = round((total_acertos / total_questoes) * 100) if total_questoes > 0 else 0
    
    return jsonify({
        "tempoTotal": tempo_total_formatado,
        "desempenho": desempenho,
        "acertos": total_acertos,
        "erros": total_erros,
        "progressoEdital": progresso_edital,
        "topicosConcluidos": topicos_concluidos_count,
        "totalTopicos": total_topicos_plano
    })

@app.route('/api/planos/remover/<plano_id>', methods=['DELETE'])
def remover_plano(plano_id):
    utilizador_atual = 'aluno'

    # --- 1. Remover da lista de planos do usuário ---
    planos_usuario = read_json('planos.json', default_value={})
    if utilizador_atual in planos_usuario and plano_id in planos_usuario.get(utilizador_atual, []):
        planos_usuario[utilizador_atual].remove(plano_id)
        write_json('planos.json', planos_usuario)

    # --- 2. Obter disciplinas do plano e REINICIAR o planejamento ---
    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    disciplinas_do_plano = []
    if plano_id in planos_detalhes:
        disciplinas_do_plano = [d.get("nome") for d in planos_detalhes[plano_id].get("disciplinas", [])]
        
        # Apenas reinicia o planejamento gerado para o plano
        if 'planejamento_detalhado' in planos_detalhes[plano_id]:
            planos_detalhes[plano_id]['planejamento_detalhado'] = []
        
        write_json('planos_detalhes.json', planos_detalhes)

    # --- 3. Verificar se era o plano ativo e limpar ---
    config = read_json('config_usuario.json', default_value={})
    if config.get(utilizador_atual, {}).get('plano_ativo_id') == plano_id:
        config[utilizador_atual]['plano_ativo_id'] = None
        write_json('config_usuario.json', config)

    # --- 4. Limpar o progresso salvo para este plano ---
    progresso = read_json('progresso_usuario.json', default_value={})
    if utilizador_atual in progresso and plano_id in progresso[utilizador_atual]:
        del progresso[utilizador_atual][plano_id]
        write_json('progresso_usuario.json', progresso)

    # --- 5. Remover todo o histórico de estudos baseado nas disciplinas do plano ---
    # Isso é um passo drástico; talvez melhor filtrar no frontend ou considerar se é realmente necessário apagar o histórico de tudo.
    # Por enquanto, mantém a lógica de remover logs associados a essas disciplinas.
    if disciplinas_do_plano:
        log_atividades = read_json('log_atividades.json', default_value=[])
        log_filtrado = [log for log in log_atividades if log.get("disciplina") not in disciplinas_do_plano]
        write_json('log_atividades.json', log_filtrado)

        sessoes_estudo = read_json('sessoes_estudo.json', default_value=[])
        sessoes_filtradas = [s for s in sessoes_estudo if s.get("disciplina") not in disciplinas_do_plano]
        write_json('sessoes_estudo.json', sessoes_filtradas)

        questoes = read_json('questoes.json', default_value=[])
        questoes_filtradas = [q for q in questoes if q.get("disciplina") not in disciplinas_do_plano]
        write_json('questoes.json', questoes_filtradas)

    return jsonify({"status": "Plano removido com sucesso"}), 200

# --- Rotas de Planos de Estudo ---
@app.route('/api/planos', methods=['GET'])
def get_meus_planos():
    utilizador_atual = 'aluno'
    planos_usuario_ids = read_json('planos.json', default_value={}).get(utilizador_atual, [])
    catalogo = read_json('catalogo_planos.json')
    meus_planos_detalhados = [p for p in catalogo if p.get('id') in planos_usuario_ids]
    return jsonify(meus_planos_detalhados)

@app.route('/api/planos/adicionar', methods=['POST'])
def adicionar_plano():
    plano_id = request.json.get('plano_id')
    utilizador_atual = 'aluno'
    planos_usuario = read_json('planos.json', default_value={})
    if utilizador_atual not in planos_usuario:
        planos_usuario[utilizador_atual] = []
    if plano_id not in planos_usuario[utilizador_atual]:
        planos_usuario[utilizador_atual].append(plano_id)
        write_json('planos.json', planos_usuario)
    return jsonify({"status": "ok"}), 200

@app.route('/api/historico/remover/<log_id>', methods=['DELETE'])
def remover_log_historico(log_id):
    if not log_id:
        return jsonify({"error": "ID do log não fornecido"}), 400

    log_atividades = read_json('log_atividades.json', default_value=[])
    
    log_para_remover = next((log for log in log_atividades if log.get('id') == log_id), None)

    if not log_para_remover:
        return jsonify({"error": "Registro não encontrado"}), 404

    # Remove do log principal
    log_filtrado = [log for log in log_atividades if log.get('id') != log_id]
    write_json('log_atividades.json', log_filtrado)
    
    return jsonify({"status": "Registro removido com sucesso"}), 200

@app.route('/api/historico', methods=['GET'])
def get_historico():
    data_inicio_str = request.args.get('data_inicio')
    data_fim_str = request.args.get('data_fim')
    disciplina_filtro = request.args.get('disciplina')
    termo = request.args.get('termo', '').lower()

    log_atividades = read_json('log_atividades.json', default_value=[])
    log_filtrado = log_atividades

    # Aplica filtros de data, disciplina e termo
    if data_inicio_str:
        data_inicio = datetime.strptime(data_inicio_str, '%Y-%m-%d').date()
        log_filtrado = [log for log in log_filtrado if datetime.fromisoformat(log['data']).date() >= data_inicio]

    if data_fim_str:
        data_fim = datetime.strptime(data_fim_str, '%Y-%m-%d').date()
        log_filtrado = [log for log in log_filtrado if datetime.fromisoformat(log['data']).date() <= data_fim]
    
    if disciplina_filtro:
        log_filtrado = [log for log in log_filtrado if log.get('disciplina') == disciplina_filtro]

    if termo:
        log_filtrado = [
            log for log in log_filtrado 
            if termo in log.get('disciplina', '').lower() or (log.get('topico') and termo in log.get('topico', '').lower())
        ]

    # Calcula os totais para os cards de resumo a partir dos dados JÁ filtrados
    total_minutos = sum(log.get('duracao_minutos', 0) for log in log_filtrado)
    total_acertos = sum(log.get('acertos', 0) for log in log_filtrado)
    total_erros = sum(log.get('erros', 0) for log in log_filtrado)
    total_questoes = total_acertos + total_erros
    
    desempenho = round((total_acertos / total_questoes) * 100) if total_questoes > 0 else 0
    horas = total_minutos // 60
    minutos = total_minutos % 60
    tempo_formatado = f"{horas}h{minutos:02d}min"

    # --- Lógica para o Progresso no Edital (reutilizada do dashboard) ---
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')
    
    progresso_edital = 0
    topicos_concluidos_count = 0
    topicos_pendentes_count = 0

    if plano_ativo_id:
        planos_detalhes = read_json('planos_detalhes.json', default_value={})
        disciplinas_info = planos_detalhes.get(plano_ativo_id, {}).get('disciplinas', [])
        total_topicos_plano = sum(len(d.get('topicos', [])) for d in disciplinas_info)

        progresso = read_json('progresso_usuario.json', default_value={})
        progresso_plano = progresso.get(utilizador_atual, {}).get(plano_ativo_id, {})
        topicos_concluidos_count = sum(len([idx for idx, data_info in topics.items() if data_info.get('data_conclusao')]) for topics in progresso_plano.values())
        
        progresso_edital = round((topicos_concluidos_count / total_topicos_plano) * 100) if total_topicos_plano > 0 else 0
        topicos_pendentes_count = total_topicos_plano - topicos_concluidos_count


    # Monta o objeto de resposta final
    resposta = {
        "resumo": {
            "tempo_estudo": tempo_formatado,
            "desempenho": desempenho,
            "acertos": total_acertos,
            "erros": total_erros,
            "progresso_edital": progresso_edital,
            "topicos_concluidos": topicos_concluidos_count,
            "topicos_pendentes": topicos_pendentes_count,
            "paginas_lidas": "N/A"
        },
        "atividades": sorted(log_filtrado, key=lambda x: x['data'], reverse=True)
    }
    
    return jsonify(resposta)

@app.route('/api/catalogo/planos', methods=['GET'])
def get_catalogo_planos():
    return jsonify(read_json('catalogo_planos.json'))

@app.route('/api/planos/ativo', methods=['GET'])
def get_plano_ativo():
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')
    if not plano_ativo_id:
        return jsonify({"error": "Nenhum plano ativo definido"}), 404
    catalogo = read_json('catalogo_planos.json')
    plano_ativo = next((p for p in catalogo if p.get('id') == plano_ativo_id), None)
    if plano_ativo:
        return jsonify(plano_ativo)
    return jsonify({"error": "Plano ativo não encontrado no catálogo"}), 404

@app.route('/api/planos/ativar', methods=['POST'])
def set_plano_ativo():
    utilizador_atual = 'aluno'
    plano_id = request.json.get('plano_id')
    config = read_json('config_usuario.json', default_value={})
    config.setdefault(utilizador_atual, {})['plano_ativo_id'] = plano_id
    write_json('config_usuario.json', config)
    return jsonify({"status": "Plano ativo definido com sucesso"})

@app.route('/api/plano/<plano_id>/detalhes', methods=['GET'])
def get_plano_detalhes(plano_id):
    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    detalhes = planos_detalhes.get(plano_id)
    if detalhes:
        return jsonify(detalhes)
    return jsonify({"error": "Detalhes do plano não encontrados"}), 404

@app.route('/api/plano/resumo-disciplinas', methods=['GET'])
def get_resumo_disciplinas():
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')
    if not plano_ativo_id: return jsonify([])

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    disciplinas_info = planos_detalhes.get(plano_ativo_id, {}).get('disciplinas', [])
    nomes_disciplinas = [d.get('nome') for d in disciplinas_info if d.get('nome')]
    
    log_atividades = read_json('log_atividades.json')
    resumo = []

    for nome in nomes_disciplinas:
        atividades_disciplina = [log for log in log_atividades if log.get('disciplina') == nome]
        total_min = sum(s.get('duracao_minutos', 0) for s in atividades_disciplina)
        tempo_fmt = f"{total_min // 60}h{total_min % 60:02}m" if total_min > 0 else "-"
        
        acertos = sum(q.get('acertos', 0) for q in atividades_disciplina)
        erros = sum(q.get('erros', 0) for q in atividades_disciplina)
        total_q = acertos + erros
        desempenho = round((acertos / total_q) * 100) if total_q > 0 else 0
        resumo.append({
            "nome": nome, "tempo_estudado": tempo_fmt, "acertos": acertos,
            "erros": erros, "desempenho": desempenho, "total_questoes": total_q
        })
    return jsonify(resumo)

@app.route('/api/disciplina/detalhes/<plano_id>/<path:disciplina_nome>')
def get_disciplina_detalhes(plano_id, disciplina_nome):
    disciplina_nome_decoded = unquote(disciplina_nome) 
    utilizador_atual = 'aluno'

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    disciplina_info = next((d for d in planos_detalhes.get(plano_id, {}).get('disciplinas', []) if d['nome'] == disciplina_nome_decoded), None)
    
    if not disciplina_info:
        return jsonify({"error": "Disciplina não encontrada"}), 404
    
    log_atividades = read_json('log_atividades.json', default_value=[])
    
    topicos_com_stats = []
    lista_de_topicos_nomes = disciplina_info.get('topicos', [])

    for i_topico, nome_topico in enumerate(lista_de_topicos_nomes):
        atividades_topico = [log for log in log_atividades if log.get("disciplina") == disciplina_nome_decoded and log.get("topico") == nome_topico]
        
        tempo_topico = sum(log.get("duracao_minutos", 0) for log in atividades_topico) 
        acertos_topico = sum(log.get("acertos", 0) for log in atividades_topico)
        erros_topico = sum(log.get("erros", 0) for log in atividades_topico)
        questoes_topico = acertos_topico + erros_topico
        desempenho_topico = round((acertos_topico / questoes_topico) * 100) if questoes_topico > 0 else 0
        
        topicos_com_stats.append({
            "nome": nome_topico,
            "index": i_topico,
            "stats": {
                "tempo_total_min": tempo_topico,
                "acertos": acertos_topico,
                "erros": erros_topico,
                "total_questoes": questoes_topico,
                "desempenho": desempenho_topico
            }
        })

    total_topicos = len(lista_de_topicos_nomes)

    progresso = read_json('progresso_usuario.json', default_value={})
    topicos_concluidos_indices_map = progresso.get(utilizador_atual, {}).get(plano_id, {}).get(disciplina_nome_decoded, {})
    topicos_concluidos_indices = [int(idx) for idx, data_info in topicos_concluidos_indices_map.items() if data_info.get('data_conclusao')]
    
    topicos_concluidos_count = len(topicos_concluidos_indices)
    progresso_percentual = round((topicos_concluidos_count / total_topicos) * 100) if total_topicos > 0 else 0

    sessoes_disciplina = [log for log in log_atividades if log.get('disciplina') == disciplina_nome_decoded]
    total_minutos = sum(s.get('duracao_minutos', 0) for s in sessoes_disciplina)
    tempo_total_formatado = f"{total_minutos // 60}h{total_minutos % 60:02d}min"

    total_acertos = sum(q.get('acertos', 0) for q in sessoes_disciplina)
    total_erros = sum(q.get('erros', 0) for q in sessoes_disciplina)
    desempenho = round((total_acertos / (total_acertos + total_erros)) * 100) if (total_acertos + total_erros) > 0 else 0

    return jsonify({
        "nome": disciplina_nome_decoded,
        "topicos": topicos_com_stats,
        "progresso": {
            "concluidos_indices": topicos_concluidos_indices,
            "concluidos_count": topicos_concluidos_count,
            "total_topicos": total_topicos,
            "percentual": progresso_percentual
        },
        "stats": {
            "tempoTotal": tempo_total_formatado,
            "desempenho": desempenho,
            "acertos": total_acertos,
            "erros": total_erros
        }
    })

@app.route('/api/disciplinas/remover', methods=['DELETE'])
def remover_disciplina():
    dados = request.json
    plano_id = dados.get('planoId')
    disciplina_nome = dados.get('disciplinaNome')
    utilizador_atual = 'aluno'

    if not all([plano_id, disciplina_nome]):
        return jsonify({"error": "Dados insuficientes"}), 400

    # 1. Remove a disciplina da estrutura do plano (planos_detalhes.json)
    planos_detalhes = read_json('planos_detalhes.json')
    if plano_id in planos_detalhes:
        disciplinas_plano = planos_detalhes[plano_id].get('disciplinas', [])
        disciplinas_plano = [d for d in disciplinas_plano if d.get('nome') != disciplina_nome]
        planos_detalhes[plano_id]['disciplinas'] = disciplinas_plano
        write_json('planos_detalhes.json', planos_detalhes)
    
    # 2. Remove o progresso da disciplina (progresso_usuario.json)
    progresso = read_json('progresso_usuario.json')
    if plano_id in progresso.get(utilizador_atual, {}) and disciplina_nome in progresso[utilizador_atual][plano_id]:
        del progresso[utilizador_atual][plano_id][disciplina_nome]
        write_json('progresso_usuario.json', progresso)

    # 3. Remove o histórico de estudos (logs)
    for filename in ['log_atividades.json']: 
        logs = read_json(filename)
        logs_filtrados = [log for log in logs if log.get('disciplina') != disciplina_nome]
        write_json(filename, logs_filtrados)

    return jsonify({"status": "Disciplina removida com sucesso"}), 200

@app.route('/api/disciplinas/adicionar', methods=['POST'])
def adicionar_disciplina():
    dados = request.json
    plano_id = dados.get('planoId')
    nome_disciplina = dados.get('nomeDisciplina')
    topicos = dados.get('topicos', [])

    if not all([plano_id, nome_disciplina]):
        return jsonify({"error": "Dados insuficientes"}), 400

    planos_detalhes = read_json('planos_detalhes.json')

    if plano_id not in planos_detalhes:
        return jsonify({"error": "Plano não encontrado"}), 404

    # Verifica se a disciplina já existe para evitar duplicatas
    for disciplina in planos_detalhes[plano_id].get('disciplinas', []):
        if disciplina.get('nome').lower() == nome_disciplina.lower():
            return jsonify({"error": "Uma disciplina com este nome já existe neste plano."}), 409 # 409 Conflict

    # Adiciona a nova disciplina
    nova_disciplina_obj = {
        "nome": nome_disciplina,
        "topicos": topicos
    }
    planos_detalhes[plano_id]['disciplinas'].append(nova_disciplina_obj)
    
    write_json('planos_detalhes.json', planos_detalhes)

    return jsonify({"status": "Disciplina adicionada com sucesso"}), 201 # 201 Created

@app.route('/api/disciplina/progresso', methods=['POST'])
def salvar_progresso():
    utilizador_atual = 'aluno'
    data = request.json
    plano_id, disciplina_nome, topico_index_int, is_concluido = data.get('planoId'), data.get('disciplinaNome'), data.get('topicoIndex'), data.get('isConcluido')
    topico_index_str = str(topico_index_int) # Armazena como string no JSON

    progresso = read_json('progresso_usuario.json', default_value={})
    prog_user = progresso.setdefault(utilizador_atual, {})
    prog_plano = prog_user.setdefault(plano_id, {})
    prog_disciplina_topicos = prog_plano.setdefault(disciplina_nome, {})
    
    if is_concluido:
        # Marca o tópico como concluído, registrando a data. Isso significa que ele foi estudado.
        prog_disciplina_topicos[topico_index_str] = {
            "data_conclusao": datetime.now().isoformat(),
            "nivel_srs": 0, # Reseta SRS ou o mantém? Por padrão, reseta.
            "proxima_revisao": (datetime.now().date() + timedelta(days=1)).isoformat() # Primeira revisão para amanhã
        }
    else:
        # Se desmarcado, remove a entrada de progresso para esse tópico
        if topico_index_str in prog_disciplina_topicos:
            del prog_disciplina_topicos[topico_index_str]
    
    write_json('progresso_usuario.json', progresso)

    # --- LÓGICA PARA ATUALIZAR O PLANO (MARCAR ITENS CONCLUÍDOS NO PLANEJAMENTO) ---
    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    plano_detalhes_atual = planos_detalhes.get(plano_id, {})
    planejamento_detalhado = planos_detalhes_atual.get('planejamento_detalhado', [])

    topico_nome_no_plano = None
    disciplina_completa_do_edital = next((d for d in plano_detalhes_atual.get('disciplinas', []) if d['nome'] == disciplina_nome), None)
    if disciplina_completa_do_edital:
        try: # Added try-except to prevent IndexError if topico_index_int is out of bounds
            topico_nome_no_plano = disciplina_completa_do_edital['topicos'][topico_index_int]
        except IndexError:
            print(f"Erro: índice de tópico {topico_index_int} fora dos limites para disciplina {disciplina_nome}")
            return jsonify({"status": "Erro: Tópico não encontrado para atualização do planejamento"}), 400


    if topico_nome_no_plano:
        # Percorre o planejamento futuro (a partir de hoje) para marcar/desmarcar
        hoje_date = datetime.now().date()
        for dia_planejado in planejamento_detalhado:
            data_do_item_planejado = datetime.strptime(dia_planejado['data'], '%Y-%m-%d').date()
            # Apenas atualiza itens que estão no dia de hoje ou futuro
            if data_do_item_planejado >= hoje_date: 
                for item_plano in dia_planejado.get('itens', []):
                    # Garante que é o mesmo tópico e disciplina
                    if (item_plano.get('disciplina') == disciplina_nome and 
                        item_plano.get('topico') == topico_nome_no_plano):
                        if is_concluido:
                            item_plano['status'] = 'concluido'
                        else:
                            # Se desmarcado, reverte para 'planejado' e não adiciona ID para não duplicar se já tiver
                            # Não deve agendar nova revisão aqui, isso é feito por registrar_estudo
                            item_plano['status'] = 'planejado' 
        
        planos_detalhes[plano_id]['planejamento_detalhado'] = planejamento_detalhado
        write_json('planos_detalhes.json', planos_detalhes)

    return jsonify({"status": "Progresso salvo com sucesso"})

def calcular_proxima_revisao_fixa(nivel_srs_atual):
    """
    Calcula o próximo intervalo de revisão com base em um ciclo fixo.
    Quando o ciclo termina, ele reinicia.
    Retorna uma tupla: (novo_nivel_srs, dias_para_proxima_revisao).
    """
    ciclo_revisao_dias = [1, 7, 15, 30, 60]  # Ciclo fixo em dias

    if nivel_srs_atual < len(ciclo_revisao_dias):
        # Se ainda não completou o ciclo, pega o próximo intervalo
        dias_para_adicionar = ciclo_revisao_dias[nivel_srs_atual]
        novo_nivel = nivel_srs_atual + 1
        return novo_nivel, dias_para_adicionar
    else:
        # ALTERAÇÃO AQUI: Se o ciclo já foi completo, reinicia do zero.
        # A próxima revisão será em 1 dia e o nível volta para 1.
        dias_para_adicionar = ciclo_revisao_dias[0]  # Volta para o primeiro item do ciclo (1 dia)
        novo_nivel = 1  # Reseta o nível para o início do próximo ciclo
        return novo_nivel, dias_para_adicionar
        
# --- Rotas de Planejamento, Metas e Revisões ---
@app.route('/api/atividades/ultimas', methods=['GET'])
def get_ultimas_atividades():
    log_atividades = read_json('log_atividades.json', default_value=[])
    return jsonify(log_atividades)

# app.py

@app.route('/api/revisoes', methods=['GET'])
def get_revisoes():
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

    # Pega o filtro de status da URL, padrão para 'programadas'
    status_filter = request.args.get('status', 'programadas')

    all_revisions_for_counts = [] # Para calcular as contagens totais por categoria
    filtered_revisions = []      # Para retornar a lista filtrada

    if plano_ativo_id:
        planos_detalhes = read_json('planos_detalhes.json', default_value={})
        planejamento_detalhado = planos_detalhes.get(plano_ativo_id, {}).get('planejamento_detalhado', [])

        hoje_date = datetime.now().date()

        for dia_planejado in planejamento_detalhado:
            dia_data_str = dia_planejado['data']
            try:
                dia_data = datetime.strptime(dia_data_str, '%Y-%m-%d').date()
            except ValueError:
                print(f"DEBUG: Data inválida no planejamento_detalhado: {dia_data_str}")
                continue

            for item in dia_planejado.get('itens', []):
                # Apenas processa itens de REVISAO
                if item.get('tipo_estudo') == 'REVISAO': 
                    item_id = item.get('id')
                    if not item_id:
                        item_id = str(uuid.uuid4())
                        item['id'] = item_id # Atribui o ID de volta ao item original no planejamento

                    current_stored_status = item.get('status', 'planejado')
                    effective_status_for_filter = current_stored_status

                    # CORREÇÃO: Verifica os status no plural ('concluidas', 'ignoradas')
                    if current_stored_status in ['concluidas', 'ignoradas']:
                        effective_status_for_filter = current_stored_status
                    elif current_stored_status == 'planejado': # Só entra aqui se o item está 'planejado'
                        if dia_data > hoje_date:
                            effective_status_for_filter = 'programadas'
                        elif dia_data < hoje_date:
                            effective_status_for_filter = 'atrasadas'
                        else: # dia_data == hoje_date (hoje e planejado)
                            effective_status_for_filter = 'programadas'
                    
                    # Constrói o objeto de revisão para adicionar às listas
                    revision_data = {
                        "id": item_id,
                        "disciplina": item.get('disciplina'),
                        "topico": item.get('topico'),
                        "tempo_estimado_minutos": item.get('tempo_estimado_minutos'),
                        "data_agendada": dia_data_str,
                        "tipo_estudo": item.get('tipo_estudo'),
                        "status": effective_status_for_filter # Usa o status efetivo para categorização
                    }

                    # Adiciona a todas as revisões para contagem, independentemente do filtro
                    all_revisions_for_counts.append(revision_data)

                    # Se o status efetivo corresponde ao filtro solicitado, adicione à lista de retorno
                    if effective_status_for_filter == status_filter:
                        filtered_revisions.append(revision_data)

    # CORREÇÃO: Usa os status no plural para a contagem
    counts = {
        "programadas": len([rev for rev in all_revisions_for_counts if rev['status'] == 'programadas']),
        "atrasadas": len([rev for rev in all_revisions_for_counts if rev['status'] == 'atrasadas']),
        "ignoradas": len([rev for rev in all_revisions_for_counts if rev['status'] == 'ignoradas']),
        "concluidas": len([rev for rev in all_revisions_for_counts if rev['status'] == 'concluidas'])
    }

    # Ordena as revisões filtradas pela data agendada
    filtered_revisions.sort(key=lambda x: x['data_agendada'])

    return jsonify({"revisoes": filtered_revisions, "counts": counts})

@app.route('/api/revisoes/concluir/<revisao_id>', methods=['POST'])
def concluir_revisao(revisao_id):
    success, message, target_item = update_revision_status_in_planning(revisao_id, 'concluidas')

    if not success:
        return jsonify({"error": message}), 404

    try:
        utilizador_atual = 'aluno'
        config = read_json('config_usuario.json', default_value={})
        plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

        if plano_ativo_id and target_item:
            planos_detalhes = read_json('planos_detalhes.json', default_value={})
            plano_atual = planos_detalhes.get(plano_ativo_id, {})
            planejamento_detalhado = plano_atual.get('planejamento_detalhado', [])

            disciplina_nome = target_item.get('disciplina')
            topico_nome = target_item.get('topico')

            if disciplina_nome and topico_nome:
                progresso = read_json('progresso_usuario.json')
                prog_plano = progresso.setdefault(utilizador_atual, {}).setdefault(plano_ativo_id, {})
                prog_disciplina = prog_plano.setdefault(disciplina_nome, {})

                disciplina_edital = next((d for d in plano_atual.get('disciplinas', []) if d.get('nome') == disciplina_nome), None)
                
                if disciplina_edital:
                    topico_index_found = next((idx for idx, t in enumerate(disciplina_edital.get('topicos', [])) if t == topico_nome), None)
                    
                    if topico_index_found is not None:
                        topico_index_str = str(topico_index_found)
                        topico_prog_atual = prog_disciplina.get(topico_index_str, {"nivel_srs": 0})
                        
                        # --- LÓGICA DE SRS COM CICLO FIXO ---
                        nivel_srs_atual = topico_prog_atual.get('nivel_srs', 0)
                        novo_nivel, dias_para_adicionar = calcular_proxima_revisao_fixa(nivel_srs_atual)
                        proxima_revisao_data = datetime.now().date() + timedelta(days=dias_para_adicionar)
                        proxima_revisao_str = proxima_revisao_data.isoformat()
                        
                        # Atualiza o progresso do tópico
                        prog_disciplina[topico_index_str] = {
                            "nivel_srs": novo_nivel,
                            "data_ultima_revisao": datetime.now().isoformat(),
                            "proxima_revisao": proxima_revisao_str,
                            "data_conclusao": topico_prog_atual.get('data_conclusao') or datetime.now().isoformat()
                        }
                        write_json('progresso_usuario.json', progresso)

                        # --- LÓGICA DE REAGENDAMENTO NO PLANEJAMENTO ---
                        
                        # 1. Remove futuras revisões 'planejadas' para este tópico
                        hoje_date = datetime.now().date()
                        for dia_p in planejamento_detalhado:
                            itens_a_manter = [
                                item for item in dia_p.get('itens', [])
                                if not (
                                    item.get('disciplina') == disciplina_nome and
                                    item.get('topico') == topico_nome and
                                    item.get('tipo_estudo') == 'REVISAO' and
                                    item.get('status') == 'planejado' and
                                    datetime.strptime(dia_p['data'], '%Y-%m-%d').date() > hoje_date
                                )
                            ]
                            dia_p['itens'] = itens_a_manter

                        # 2. Adiciona a nova revisão gerada pelo SRS
                        log_atividades = read_json('log_atividades.json', default_value=[])
                        desempenho = get_topic_performance(disciplina_nome, topico_nome, log_atividades)
                        tempo_revisao = 15 if desempenho > 90 else 25 if desempenho > 75 else 40
                        
                        nova_revisao_obj = {
                            "id": str(uuid.uuid4()),
                            "disciplina": disciplina_nome, "topico": topico_nome, 
                            "tempo_estimado_minutos": tempo_revisao, "status": "planejado", "tipo_estudo": "REVISAO"
                        }

                        # Adiciona o objeto da nova revisão na data correta
                        dia_existente = next((d for d in planejamento_detalhado if d.get('data') == proxima_revisao_str), None)
                        if dia_existente:
                            dia_existente['itens'].append(nova_revisao_obj)
                        else:
                            map_weekday = {0: "segunda", 1: "terca", 2: "quarta", 3: "quinta", 4: "sexta", 5: "sabado", 6: "domingo"}
                            novo_dia = {
                                "data": proxima_revisao_str,
                                "dia_semana": map_weekday.get(proxima_revisao_data.weekday()), 
                                "itens": [nova_revisao_obj]
                            }
                            planejamento_detalhado.append(novo_dia)
                        
                        planejamento_detalhado.sort(key=lambda x: x['data'])
                        planos_detalhes[plano_ativo_id]['planejamento_detalhado'] = planejamento_detalhado
                        write_json('planos_detalhes.json', planos_detalhes)

        return jsonify({"status": f"Revisão concluída! Próxima revisão agendada para {proxima_revisao_str}"}), 200

    except Exception as e:
        import traceback
        print("--- ERRO AO CONCLUIR E REAGENDAR REVISÃO ---")
        traceback.print_exc()
        return jsonify({
            "status": "Revisão marcada como concluída, mas falhou ao agendar a próxima.",
            "warning": str(e)
        }), 200

@app.route('/api/revisoes/ignorar/<revisao_id>', methods=['POST'])
def ignorar_revisao(revisao_id):
    """
    Atualiza o status de uma revisão para 'ignoradas'.
    Isso move a revisão para a aba de arquivadas, em vez de reagendá-la.
    """
    # Usamos o plural 'ignoradas' para manter o padrão de 'concluidas'.
    success, message, _ = update_revision_status_in_planning(revisao_id, 'ignoradas')
    
    if success:
        return jsonify({"status": message}), 200
    
    return jsonify({"error": message}), 404

@app.route('/api/revisoes/restaurar/<revisao_id>', methods=['POST'])
def restaurar_revisao(revisao_id):
    """
    Encontra uma revisão ignorada, muda seu status para 'planejado'
    e a move para a data de hoje para ser estudada.
    """
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

    if not plano_ativo_id:
        return jsonify({"error": "Nenhum plano ativo definido."}), 400

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    if plano_ativo_id not in planos_detalhes:
        return jsonify({"error": "Detalhes do plano ativo não encontrados."}), 404

    planejamento_detalhado = planos_detalhes[plano_ativo_id].get('planejamento_detalhado', [])
    
    item_para_restaurar = None
    dia_original_obj = None

    # Encontra e remove o item da sua posição original
    for dia_planejado in planejamento_detalhado:
        item_encontrado = next((item for item in dia_planejado.get('itens', []) if item.get('id') == revisao_id and item.get('status') == 'ignoradas'), None)
        if item_encontrado:
            item_para_restaurar = item_encontrado
            dia_planejado['itens'].remove(item_encontrado)
            # Se o dia ficar vazio após a remoção, marca o dia inteiro para ser removido
            if not dia_planejado['itens']:
                dia_original_obj = dia_planejado
            break
    
    if dia_original_obj:
        planejamento_detalhado.remove(dia_original_obj)

    if not item_para_restaurar:
        return jsonify({"error": "Revisão ignorada não encontrada para restaurar."}), 404

    # Modifica o item para restauração
    item_para_restaurar['status'] = 'planejado'
    
    # Adiciona o item restaurado na data de hoje
    hoje_str = datetime.now().date().isoformat()
    map_weekday_para_nome_dia = {0: "segunda", 1: "terca", 2: "quarta", 3: "quinta", 4: "sexta", 5: "sabado", 6: "domingo"}
    
    dia_de_hoje_existente = next((dia for dia in planejamento_detalhado if dia.get('data') == hoje_str), None)

    if dia_de_hoje_existente:
        dia_de_hoje_existente['itens'].append(item_para_restaurar)
    else:
        # Cria um novo dia no planejamento para hoje
        hoje_obj = datetime.now().date()
        novo_dia_entry = {
            "data": hoje_str,
            "dia_semana": map_weekday_para_nome_dia.get(hoje_obj.weekday(), "desconhecido"),
            "itens": [item_para_restaurar]
        }
        planejamento_detalhado.append(novo_dia_entry)
        planejamento_detalhado.sort(key=lambda x: x['data']) # Mantém a ordem

    # Salva as alterações no arquivo
    planos_detalhes[plano_ativo_id]['planejamento_detalhado'] = planejamento_detalhado
    write_json('planos_detalhes.json', planos_detalhes)
    
    return jsonify({"status": "Revisão restaurada para a fila de estudos de hoje."}), 200

@app.route('/api/revisoes/remover/<revisao_id>', methods=['DELETE'])
def remover_revisao_by_id(revisao_id):
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

    if not plano_ativo_id:
        return jsonify({"error": "Nenhum plano ativo definido."}), 400

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    plano_detalhes_atual = planos_detalhes.get(plano_ativo_id, {})
    planejamento_detalhado = plano_detalhes_atual.get('planejamento_detalhado', [])

    original_length_total_items = sum(len(d.get('itens', [])) for d in planejamento_detalhado)
    
    # Filtra o item a ser removido
    new_planejamento_detalhado = []
    for dia_planejado in planejamento_detalhado:
        itens_filtrados = [item for item in dia_planejado.get('itens', []) if item.get('id') != revisao_id]
        if itens_filtrados: # Only keep the day if it still has items
            dia_planejado['itens'] = itens_filtrados
            new_planejamento_detalhado.append(dia_planejado)
    
    planos_detalhes[plano_ativo_id]['planejamento_detalhado'] = new_planejamento_detalhado
    write_json('planos_detalhes.json', planos_detalhes)

    new_length_total_items = sum(len(d.get('itens', [])) for d in new_planejamento_detalhado)
    if new_length_total_items < original_length_total_items:
         return jsonify({"status": "Revisão removida com sucesso."}), 200
    
    return jsonify({"error": "Revisão não encontrada."}), 404

def update_revision_status_in_planning(revisao_id, new_status):
    """
    Encontra um item de revisão por seu ID no plano ativo e atualiza seu status.
    Retorna (success_boolean, message, found_item_dict).
    """
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

    if not plano_ativo_id:
        return False, "Nenhum plano ativo definido.", None

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    if plano_ativo_id not in planos_detalhes:
        return False, "Detalhes do plano ativo não encontrados.", None
    
    planejamento_detalhado = planos_detalhes[plano_ativo_id].get('planejamento_detalhado', [])
    
    item_found = False
    target_item_copy = None
    for dia_planejado in planejamento_detalhado:
        for item in dia_planejado.get('itens', []):
            if item.get('id') == revisao_id:
                item['status'] = new_status
                target_item_copy = item.copy() # Retorna uma cópia do item modificado
                item_found = True
                break
        if item_found:
            break
            
    if item_found:
        write_json('planos_detalhes.json', planos_detalhes)
        return True, f"Status da revisão atualizado para {new_status}", target_item_copy
    else:
        return False, "Revisão não encontrada no planejamento.", None

@app.route('/api/lembretes/hoje', methods=['GET'])
def get_lembretes_hoje():
    lembretes_genericos = read_json('lembretes.json')
    hoje_str = datetime.now().strftime('%Y-%m-%d')
    # Filtra apenas os lembretes para hoje
    lembretes_filtrados_hoje = [lembrete for lembrete in lembretes_genericos if lembrete.get('data_revisao') == hoje_str]
    
    return jsonify(lembretes_filtrados_hoje)

@app.route('/api/lembretes/criar', methods=['POST'])
def criar_lembrete():
    lembretes = read_json('lembretes.json')
    dados = request.json
    novo_lembrete = {
        "id": str(uuid.uuid4()),
        "texto": dados.get('texto', ''),
        "data_criacao": datetime.now().isoformat(),
        "data_revisao": dados.get('data_revisao') 
    }
    lembretes.insert(0, novo_lembrete)
    write_json('lembretes.json', lembretes)
    return jsonify(novo_lembrete), 201

@app.route('/api/lembretes/deletar/<lembrete_id>', methods=['DELETE'])
def deletar_lembrete(lembrete_id):
    lembretes = read_json('lembretes.json')
    lembretes_filtrados = [l for l in lembretes if l.get('id') != lembrete_id]
    if len(lembretes_filtrados) < len(lembretes):
        write_json('lembretes.json', lembretes_filtrados)
        return jsonify({"status": "ok"}), 200
    return jsonify({"error": "Lembrete não encontrado"}), 404

@app.route('/api/metas_semanais_globais', methods=['GET', 'POST'])
def metas_semanais_globais():
    utilizador_atual = 'aluno'
    metas_data = read_json('metas_semana.json', default_value={})
    user_metas = metas_data.get(utilizador_atual, {})

    if request.method == 'POST':
        data = request.json
        user_metas["meta_tempo_minutos"] = data.get('meta_tempo_minutos', 0)
        user_metas["meta_questoes"] = data.get('meta_questoes', 0)
        user_metas["data_definicao_meta"] = datetime.now().isoformat()
        metas_data[utilizador_atual] = user_metas
        write_json('metas_semana.json', metas_data)
        return jsonify({"status": "Metas salvas com sucesso"})

    data_definicao_meta_str = user_metas.get("data_definicao_meta")
    
    if data_definicao_meta_str:
        data_definicao_meta_obj = datetime.fromisoformat(data_definicao_meta_str)
        dias_para_ultimo_domingo = (datetime.now().weekday() + 1) % 7
        start_of_current_week = datetime.now().date() - timedelta(days=dias_para_ultimo_domingo)

        if data_definicao_meta_obj.date() < start_of_current_week:
             user_metas = {"meta_tempo_minutos": 0, "meta_questoes": 0, "data_definicao_meta": None}
             data_definicao_meta_str = None

    current_study_data = get_user_total_study_data_for_week(data_definicao_meta_str)
    
    return jsonify({
        "meta_tempo_minutos": user_metas.get("meta_tempo_minutos", 0),
        "progresso_tempo_minutos": current_study_data["minutos_estudados"],
        "progresso_questoes": current_study_data["questoes_resolvidas"]
    })

@app.route('/api/planejamento/semanal', methods=['GET'])
def get_planejamento_semanal():
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

    data_inicio_str = request.args.get('data_inicio')
    data_fim_str = request.args.get('data_fim')

    # Mapeamento do weekday (0=segunda, 6=domingo) para o nome da chave no JSON do planejamento
    map_weekday_to_nome_dia = {
        0: "segunda", 1: "terca", 2: "quarta", 3: "quinta", 
        4: "sexta", 5: "sabado", 6: "domingo" 
    }

    # Inicializa planning_data na ordem que o frontend espera (Segunda-feira primeiro)
    planejamento_para_semana_exibicao = {
        "segunda": [], "terca": [], "quarta": [], "quinta": [], 
        "sexta": [], "sabado": [], "domingo": []
    }
    
    response_data = {
        "has_planning": False,
        "planning_data": planejamento_para_semana_exibicao
    }

    if not plano_ativo_id:
        return jsonify(response_data)

    if not data_inicio_str or not data_fim_str:
        return jsonify({"error": "Datas de início e fim da semana são obrigatórias."}), 400

    try:
        data_inicio = datetime.strptime(data_inicio_str, '%Y-%m-%d').date()
        data_fim = datetime.strptime(data_fim_str, '%Y-%m-%d').date()
    except ValueError:
        return jsonify({"error": "Formato de data inválido. Use YYYY-MM-DD."}), 400

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    plano_detalhes = planos_detalhes.get(plano_ativo_id, {})
    
    planejamento_detalhado_completo = plano_detalhes.get('planejamento_detalhado', [])

    has_any_item_in_week = False
    for dia_planejado_obj in planejamento_detalhado_completo:
        try:
            item_data = datetime.fromisoformat(dia_planejado_obj['data']).date()
            
            if data_inicio <= item_data <= data_fim:
                weekday_index = item_data.weekday()
                nome_do_dia_semana_para_chave = map_weekday_to_nome_dia.get(weekday_index, "desconhecido") # Usar .get para segurança
                
                if nome_do_dia_semana_para_chave not in planejamento_para_semana_exibicao:
                    planejamento_para_semana_exibicao[nome_do_dia_semana_para_chave] = []
                
                planejamento_para_semana_exibicao[nome_do_dia_semana_para_chave].extend(dia_planejado_obj['itens'])
                has_any_item_in_week = True

        except (ValueError, KeyError) as e:
            print(f"Erro ao processar item de planejamento: {dia_planejado_obj}. Erro: {e}")
            continue 
    
    response_data["has_planning"] = has_any_item_in_week
    response_data["planning_data"] = planejamento_para_semana_exibicao
    
    return jsonify(response_data)
    
@app.route('/api/planejamento/salvar', methods=['POST'])
def salvar_planejamento_semanal():
    utilizador_atual = 'aluno'
    data = request.json
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

    if not plano_ativo_id: return jsonify({"error": "Nenhum plano ativo definido"}), 400

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    if plano_ativo_id not in planos_detalhes: return jsonify({"error": "Plano não encontrado"}), 404

    # Salva em 'planejamento_detalhado'
    plano_detalhes = planos_detalhes.get(plano_ativo_id, {})
    plano_detalhes['planejamento_detalhado'] = data # Assume que 'data' é o array completo do planejamento detalhado
    planos_detalhes[plano_ativo_id] = plano_detalhes
    
    # Remover o campo antigo se ainda existir para evitar confusão
    if 'planejamento_semanal' in planos_detalhes[plano_ativo_id]:
        del planos_detalhes[plano_ativo_id]['planejamento_semanal']

    write_json('planos_detalhes.json', planos_detalhes)
    return jsonify({"status": "Planejamento salvo com sucesso!"})

@app.route('/api/planejamento/hoje', methods=['GET'])
def get_planejamento_do_dia():
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

    if not plano_ativo_id:
        return jsonify({"error": "Nenhum plano ativo definido."}), 404

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    plano_detalhes = planos_detalhes.get(plano_ativo_id, {})
    
    planejamento_detalhado_completo = plano_detalhes.get('planejamento_detalhado', [])
    
    hoje_str = datetime.now().date().isoformat()

    atividades_hoje = []
    for dia_planejado_obj in planejamento_detalhado_completo:
        if dia_planejado_obj['data'] == hoje_str:
            atividades_hoje = [
                item for item in dia_planejado_obj.get('itens', []) 
                if item.get('status') != 'concluido' and item.get('status') != 'ignorada' # Não mostra ignoradas também
            ]
            break 

    return jsonify(atividades_hoje)


# --- Rotas de Estatísticas ---
@app.route('/api/constancia', methods=['GET'])
def get_constancia_data():
    log_atividades = read_json('log_atividades.json')
    # Conta dias com qualquer duração de estudo
    datas_de_estudo_com_tempo = {datetime.fromisoformat(log['data']).date() for log in log_atividades if log.get('duracao_minutos', 0) > 0}

    if not datas_de_estudo_com_tempo:
        return jsonify({"constancia_percentual": 0, "dias_estudados": 0, "dias_inativos": 0, "dias": [], "streak_atual": 0, "streak_recorde": 0})

    primeira_data = min(datas_de_estudo_com_tempo)
    hoje = datetime.now().date()
    
    dias = []
    # Gera a lista de todos os dias desde o primeiro estudo até hoje
    for i in range((hoje - primeira_data).days + 1):
        dia_atual = primeira_data + timedelta(days=i)
        estudou = dia_atual in datas_de_estudo_com_tempo
        dias.append({"date": dia_atual.isoformat(), "studied": estudou, "status": "ok"})
    
    dias_totais_periodo = len(dias) # Total de dias desde o primeiro estudo
    
    # Cálculo de streak
    streak_atual = 0
    streak_recorde = 0
    current_temp_streak = 0
    
    # Percorre os dias para calcular o streak recorde
    for dia_info in dias:
        if dia_info['studied']:
            current_temp_streak += 1
        else:
            current_temp_streak = 0
        streak_recorde = max(streak_recorde, current_temp_streak)

    # Calcula o streak atual, considerando apenas até o dia anterior se hoje não foi estudado ainda
    current_date_for_streak = hoje
    temp_streak = 0
    # Loop de trás para frente a partir de "hoje"
    while current_date_for_streak >= primeira_data:
        if current_date_for_streak in datas_de_estudo_com_tempo:
            temp_streak += 1
        else:
            # Se for um dia que não estudou E não é o dia de HOJE, o streak quebra.
            if current_date_for_streak != hoje: 
                break
            elif current_date_for_streak == hoje: 
                pass 
        current_date_for_streak -= timedelta(days=1)
    streak_atual = temp_streak

    dias_estudados = len(datas_de_estudo_com_tempo)
    return jsonify({
        "constancia_percentual": round((dias_estudados / dias_totais_periodo) * 100) if dias_totais_periodo > 0 else 0,
        "dias_estudados": dias_estudados,
        "dias_inativos": dias_totais_periodo - dias_estudados,
        "dias": dias,
        "streak_atual": streak_atual,
        "streak_recorde": streak_recorde
    })


@app.route('/api/estudo/diario', methods=['GET'])
def get_estudo_diario():
    try:
        days_to_fetch = int(request.args.get('days', 30))
    except (ValueError, TypeError):
        days_to_fetch = 30

    log_atividades = read_json('log_atividades.json', default_value=[])
    
    study_minutes_per_day = {}
    
    end_date = datetime.now().date()
    for i in range(days_to_fetch):
        current_date = end_date - timedelta(days=i)
        study_minutes_per_day[current_date.isoformat()] = 0

    start_date = end_date - timedelta(days=days_to_fetch - 1)
    for log in log_atividades:
        log_date = datetime.fromisoformat(log['data']).date()
        if start_date <= log_date <= end_date:
            study_minutes_per_day[log_date.isoformat()] += log.get('duracao_minutos', 0)

    result = [
        {"date": date_str, "minutes": minutes}
        for date_str, minutes in sorted(study_minutes_per_day.items())
    ]
    
    return jsonify(result)

@app.route('/api/estudo/semanal', methods=['GET'])
def get_estudo_semanal():
    sessoes = read_json('sessoes_estudo.json')
    minutos_por_dia = [0] * 7 # Seg-Dom
    for sessao in sessoes:
        try:
            data_sessao = datetime.fromisoformat(sessao['data'])
            start_of_week = datetime.now() - timedelta(days=datetime.now().weekday())
            end_of_week = start_of_week + timedelta(days=6)
            if start_of_week.date() <= data_sessao.date() <= end_of_week.date():
                minutos_por_dia[data_sessao.weekday()] += sessao.get('duracao_minutos', 0)
        except: continue
    return jsonify(minutos_por_dia)

@app.route('/api/estudo/heatmap-data', methods=['GET'])
def get_heatmap_data():
    log_atividades = read_json('log_atividades.json')
    data_counts = {}
    for log in log_atividades:
        try:
            date_str = datetime.fromisoformat(log['data']).strftime('%Y-%m-%d')
            data_counts[date_str] = data_counts.get(date_str, 0) + log.get('duracao_minutos', 0)
        except: continue
    
    heatmap_data = {int(datetime.strptime(d, '%Y-%m-%d').timestamp()): v for d, v in data_counts.items()}
    return jsonify(heatmap_data)

@app.route('/api/estatisticas/tempo-por-disciplina', methods=['GET'])
def get_tempo_por_disciplina():
    log_atividades = read_json('log_atividades.json')
    tempo_disciplinas = {}
    for log in log_atividades:
        disciplina = log.get('disciplina', 'Desconhecida')
        tempo_disciplinas[disciplina] = tempo_disciplinas.get(disciplina, 0) + log.get('duracao_minutos', 0)
    return jsonify([{"disciplina": d, "tempo_minutos": t} for d, t in tempo_disciplinas.items()])

@app.route('/api/estatisticas/desempenho-por-disciplina', methods=['GET'])
def get_desempenho_por_disciplina():
    log_atividades = read_json('log_atividades.json')
    desempenho_disciplinas = {}
    for log in log_atividades:
        disciplina = log.get('disciplina', 'Desconhecida')
        stats = desempenho_disciplinas.setdefault(disciplina, {"acertos": 0, "erros": 0})
        stats["acertos"] += log.get('acertos', 0)
        stats["erros"] += log.get('erros', 0)
    
    result = []
    for disc, stats in desempenho_disciplinas.items():
        total = stats["acertos"] + stats["erros"]
        result.append({
            "disciplina": disc, "acertos": stats["acertos"], "erros": stats["erros"],
            "total_questoes": total,
            "percentual_acerto": round((stats["acertos"] / total) * 100) if total > 0 else 0
        })
    return jsonify(result)

@app.route('/api/estatisticas/desempenho-por-topico', methods=['GET'])
def get_desempenho_por_topico():
    log_atividades = read_json('log_atividades.json')
    desempenho_agregado = {}
    for log in log_atividades:
        if log.get('topico'):
            chave = (log['disciplina'], log['topico'])
            stats = desempenho_agregado.setdefault(chave, {"acertos": 0, "erros": 0})
            stats["acertos"] += log.get('acertos', 0)
            stats["erros"] += log.get('erros', 0)
    
    result = []
    for (disciplina, topico), stats in desempenho_agregado.items():
        total = stats["acertos"] + stats["erros"]
        if total > 0:
            result.append({
                "disciplina": disciplina, 
                "topico": topico, 
                "questoes_resolvidas": total,
                "acertos": stats["acertos"],
                "erros": stats["erros"],
                "desempenho": round((stats["acertos"] / total) * 100)
            })
    return jsonify(result)
    
@app.route('/api/config/cores-desempenho', methods=['GET', 'POST'])
def config_cores_desempenho():
    if request.method == 'POST':
        dados = request.json
        if "ruim" in dados and "medio" in dados and "bom" in dados:
            write_json('cores_desempenho.json', dados)
            return jsonify({"status": "Cores salvas com sucesso!"})
        return jsonify({"error": "Dados de cores inválidos."}), 400
    
    return jsonify(read_json('cores_desempenho.json'))

@app.route('/api/usuario/meta-diaria', methods=['GET', 'POST'])
def gerenciar_meta_diaria():
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    user_config = config.setdefault(utilizador_atual, {})

    if request.method == 'POST':
        dados = request.json
        meta_horas = dados.get('meta_horas_diarias')
        
        if meta_horas is None or not isinstance(meta_horas, (int, float)) or meta_horas < 0:
            return jsonify({"error": "Valor inválido para a meta de horas."}), 400
        
        user_config['meta_horas_diarias'] = meta_horas
        write_json('config_usuario.json', config)
        return jsonify({"status": "Meta diária salva com sucesso!"})

    meta_atual = user_config.get('meta_horas_diarias', 0)
    return jsonify({"meta_horas_diarias": meta_atual})

@app.route('/api/edital/verticalizado', methods=['GET'])
def get_edital_verticalizado():
    utilizador_atual = 'aluno'
    config = read_json('config_usuario.json', default_value={})
    plano_ativo_id = config.get(utilizador_atual, {}).get('plano_ativo_id')

    if not plano_ativo_id:
        return jsonify({"error": "Nenhum plano ativo."}), 404

    planos_detalhes = read_json('planos_detalhes.json', default_value={})
    plano_info = planos_detalhes.get(plano_ativo_id, {})
    if not plano_info:
        return jsonify({"error": "Detalhes do plano não encontrados."}), 404
        
    progresso_usuario = read_json('progresso_usuario.json', default_value={})
    progresso_plano = progresso_usuario.get(utilizador_atual, {}).get(plano_ativo_id, {})
    
    log_atividades = read_json('log_atividades.json', default_value=[])

    edital_completo = {
        "nome_plano": plano_info.get("nome", "Plano de Estudo"),
        "disciplinas": []
    }
    
    total_topicos_plano = 0
    total_topicos_concluidos_plano = 0 

    for i_disciplina, disciplina_data in enumerate(plano_info.get("disciplinas", [])):
        nome_disciplina = disciplina_data["nome"]
        topicos_disciplina = disciplina_data.get("topicos", [])
        
        topicos_concluidos_indices_map = progresso_plano.get(nome_disciplina, {})
        
        topicos_concluidos_indices = [
            int(idx) for idx, data_info in topicos_concluidos_indices_map.items() 
            if isinstance(data_info, dict) and data_info.get('data_conclusao')
        ]
        
        disciplina_info_completa = {
            "nome": nome_disciplina,
            "progresso_percent": 0,
            "stats": {"tempo_total_min": 0, "questoes": 0, "acertos": 0, "erros": 0, "desempenho": 0},
            "topicos": []
        }
        
        for i_topico, nome_topico in enumerate(topicos_disciplina):
            atividades_topico = [log for log in log_atividades if log.get("disciplina") == nome_disciplina and log.get("topico") == nome_topico]
            
            tempo_topico = sum(log.get("duracao_minutos", 0) for log in atividades_topico) 
            acertos_topico = sum(log.get("acertos", 0) for log in atividades_topico)
            erros_topico = sum(log.get("erros", 0) for log in atividades_topico)
            questoes_topico = acertos_topico + erros_topico
            desempenho_topico = round((acertos_topico / questoes_topico) * 100) if questoes_topico > 0 else 0
            
            disciplina_info_completa["stats"]["tempo_total_min"] += tempo_topico
            disciplina_info_completa["stats"]["acertos"] += acertos_topico
            disciplina_info_completa["stats"]["erros"] += erros_topico
            disciplina_info_completa["topicos"].append({
                "nome": nome_topico, "index": i_topico, "concluido": i_topico in topicos_concluidos_indices,
                "stats": {"tempo_total_min": tempo_topico, "acertos": acertos_topico, "erros": erros_topico, "questoes": questoes_topico, "desempenho": desempenho_topico}
            })

        total_topicos_disciplina = len(topicos_disciplina)
        num_concluidos_disciplina = len(topicos_concluidos_indices)
        
        disciplina_info_completa["topicos_estudados"] = num_concluidos_disciplina
        disciplina_info_completa["topicos_totais"] = total_topicos_disciplina
        
        disciplina_info_completa["progresso_percent"] = round((num_concluidos_disciplina / total_topicos_disciplina) * 100) if total_topicos_disciplina > 0 else 0
        total_questoes_disciplina = disciplina_info_completa["stats"]["acertos"] + disciplina_info_completa["stats"]["erros"]
        disciplina_info_completa["stats"]["questoes"] = total_questoes_disciplina
        if total_questoes_disciplina > 0:
            disciplina_info_completa["stats"]["desempenho"] = round((disciplina_info_completa["stats"]["acertos"] / total_questoes_disciplina) * 100)
        
        edital_completo["disciplinas"].append(disciplina_info_completa)
        
        total_topicos_plano += total_topicos_disciplina
        total_topicos_concluidos_plano += num_concluidos_disciplina 
        

    edital_completo["progresso_geral_percent"] = round((total_topicos_concluidos_plano / total_topicos_plano) * 100) if total_topicos_plano > 0 else 0
    
    return jsonify(edital_completo)

@app.route('/api/planejamento/gerar', methods=['POST'])
def gerar_planejamento_automatico():
    dados = request.json
    utilizador_atual = 'aluno'
    plano_id = dados.get('planoId')
    
    minutos_diarios_alvo = dados.get('minutosDiariosAlvo')
    
    dias_estudo_nomes = dados.get('diasEstudo')
    disciplinas_com_pesos_frontend = dados.get('disciplinasComPesos')
    max_atividades_por_dia = dados.get('numAtividadesPorDiaGeral')

    if not all([plano_id, minutos_diarios_alvo is not None, dias_estudo_nomes, disciplinas_com_pesos_frontend]):
        return jsonify({"error": "Dados incompletos para gerar o planejamento."}), 400

    if not dias_estudo_nomes:
        return jsonify({"error": "Nenhum dia de estudo selecionado."}), 400

    if minutos_diarios_alvo <= 0:
        return jsonify({"error": "Os minutos diários de estudo devem ser maiores que zero."}), 400

    planos_detalhes = read_json('planos_detalhes.json')
    plano = planos_detalhes.get(plano_id)
    if not plano: return jsonify({"error": "Plano não encontrado."}), 404

    hoje = datetime.now().date()
    log_atividades = read_json('log_atividades.json', default_value=[])
    progresso = read_json('progresso_usuario.json', default_value={})
    progresso_plano = progresso.get(utilizador_atual, {}).get(plano_id, {})
    
    # --- PREPARAÇÃO DAS FILAS DE ESTUDO ---
    fila_de_revisao = []
    fila_de_avanco = []

    # Mapeia tópicos já estudados para verificar se é avanço ou revisão
    topicos_estudados_com_progresso = {} # {(disciplina, topico_nome): {nivel_srs, proxima_revisao, data_conclusao}}
    for disciplina_nome, topicos_prog_map in progresso_plano.items():
        for index_str, dados_progresso in topicos_prog_map.items():
            try:
                disciplina_edital = next(d for d in plano.get('disciplinas', []) if d['nome'] == disciplina_nome)
                if int(index_str) < len(disciplina_edital.get('topicos', [])):
                    nome_topico_real = disciplina_edital['topicos'][int(index_str)]
                    topicos_estudados_com_progresso[(disciplina_nome, nome_topico_real)] = dados_progresso
            except (ValueError, IndexError, StopIteration, KeyError) as e:
                print(f"Erro ao processar progresso para disciplina {disciplina_nome}, índice {index_str}: {e}")
                continue

    # Popula a fila de avanço e de revisão
    for d in plano.get('disciplinas', []):
        for i_topico, t in enumerate(d.get('topicos', [])):
            topico_key = (d['nome'], t)
            
            prog_data_topico_atual = topicos_estudados_com_progresso.get(topico_key)

            if prog_data_topico_atual and prog_data_topico_atual.get('data_conclusao'):
                # Tópico já teve a teoria concluída (marcada no checkbox)
                # Verificar se precisa de revisão
                if prog_data_topico_atual.get('proxima_revisao'):
                    data_revisao = datetime.strptime(prog_data_topico_atual['proxima_revisao'], '%Y-%m-%d').date()
                    if data_revisao <= hoje: # Se a revisão está atrasada ou é para hoje
                        fila_de_revisao.append({
                            'disciplina': d['nome'], 
                            'topico': t, 
                            'data_revisao': data_revisao,
                            'tipo_estudo': 'REVISAO',
                            'nivel_srs': prog_data_topico_atual.get('nivel_srs', 0)
                        })
            else:
                # Tópico ainda NÃO teve a teoria concluída
                # Adiciona à fila de avanço (TEORIA)
                peso_disciplina_calc = next((dp.get('importancia', 50) * (100 - dp.get('conhecimento', 50) + 1) for dp in disciplinas_com_pesos_frontend if dp['nome'] == d['nome']), 0)
                fila_de_avanco.append({
                    'disciplina': d['nome'], 
                    'topico': t, 
                    'tipo_estudo': 'TEORIA',
                    'peso': peso_disciplina_calc 
                })
    
    fila_de_revisao.sort(key=lambda x: x['data_revisao']) 
    fila_de_avanco.sort(key=lambda x: x['peso'], reverse=True) 

    # --- PARÂMETROS DE TEMPO E DIAS ---
    bloco_minimo_estudo = 30 # Mínimo de minutos para uma atividade
    bloco_teoria_ideal = 45 # Tempo ideal para uma sessão de teoria

    map_weekday_para_nome_dia = {
        0: "segunda", 1: "terca", 2: "quarta", 3: "quinta", 
        4: "sexta", 5: "sabado", 6: "domingo"
    }

    dias_estudo_indices = {
        (list(map_weekday_para_nome_dia.keys())[list(map_weekday_para_nome_dia.values()).index(d)]) 
        for d in dias_estudo_nomes
    }

    planejamento_detalhado_gerado = []
    data_atual_calendario = hoje
    
    revisao_queue = list(fila_de_revisao) 
    avanco_queue = list(fila_de_avanco)
    
    disciplinas_ultima_vez_estudadas = {} 

    # Buscar planejamento existente para a frente para não duplicar
    planejamento_existente_global = plano.get('planejamento_detalhado', [])
    existing_items_map = {} # {(data, disciplina, topico, tipo_estudo): status}
    for dia_plan in planejamento_existente_global:
        for item_plan in dia_plan.get('itens', []):
            item_key = (dia_plan['data'], item_plan.get('disciplina'), item_plan.get('topico'), item_plan.get('tipo_estudo'))
            existing_items_map[item_key] = item_plan.get('status')


    for _ in range(365): # Gera planejamento para 1 ano
        if not revisao_queue and not avanco_queue:
            break 

        if data_atual_calendario.weekday() in dias_estudo_indices:
            dia_planejado_obj = {"data": data_atual_calendario.isoformat(), "dia_semana": map_weekday_para_nome_dia[data_atual_calendario.weekday()], "itens": []}
            tempo_restante_no_dia = minutos_diarios_alvo
            
            disciplinas_teoria_alocadas_hoje = set()
            
            # --- FASE 1: ALOCAR REVISÕES (Prioridade Máxima) ---
            revisoes_a_remover_da_queue = []
            for item_revisao in list(revisao_queue): # Itera sobre uma cópia
                if tempo_restante_no_dia < 15 or len(dia_planejado_obj["itens"]) >= max_atividades_por_dia:
                    break 
                
                # Verifica se o item já está no planejamento gerado (para evitar duplicatas após re-gerar)
                item_key = (data_atual_calendario.isoformat(), item_revisao['disciplina'], item_revisao['topico'], 'REVISAO')
                if existing_items_map.get(item_key) == 'planejado':
                    revisoes_a_remover_da_queue.append(item_revisao) # Já está planejado, remove da fila
                    continue

                desempenho_revisao_calculo = get_topic_performance(item_revisao['disciplina'], item_revisao['topico'], log_atividades)
                if desempenho_revisao_calculo < 0: tempo_necessario_revisao = 30
                elif desempenho_revisao_calculo < 50: tempo_necessario_revisao = 55
                elif desempenho_revisao_calculo < 75: tempo_necessario_revisao = 40
                elif desempenho_revisao_calculo < 90: tempo_necessario_revisao = 25
                else: tempo_necessario_revisao = 15
                
                tempo_a_alocar_revisao = min(tempo_necessario_revisao, tempo_restante_no_dia)
                
                if tempo_a_alocar_revisao >= 15: 
                    dia_planejado_obj["itens"].append({
                        "id": str(uuid.uuid4()), # ID para o frontend gerenciar
                        "disciplina": item_revisao['disciplina'],
                        "topico": item_revisao['topico'],
                        "tempo_estimado_minutos": int(tempo_a_alocar_revisao),
                        "status": "planejado",
                        "tipo_estudo": "REVISAO"
                    })
                    tempo_restante_no_dia -= tempo_a_alocar_revisao
                    revisoes_a_remover_da_queue.append(item_revisao)
                    disciplinas_ultima_vez_estudadas[item_revisao['disciplina']] = data_atual_calendario
            
            for rev in revisoes_a_remover_da_queue:
                if rev in revisao_queue:
                    revisao_queue.remove(rev)

            # --- FASE 2: ALOCAR 2 MATÉRIAS DE TEORIA (Avanço) ---
            candidatos_avanco_para_slots = []
            for item_avanco in avanco_queue:
                if item_avanco['disciplina'] in disciplinas_teoria_alocadas_hoje:
                    continue
                ultima_data_estudo = disciplinas_ultima_vez_estudadas.get(item_avanco['disciplina'])
                if ultima_data_estudo == data_atual_calendario - timedelta(days=1):
                    continue
                
                candidatos_avanco_para_slots.append(item_avanco)
            
            candidatos_avanco_para_slots.sort(key=lambda x: x['peso'], reverse=True)
            
            materias_teoria_alocadas_nesta_fase = []
            for _ in range(2): 
                if tempo_restante_no_dia < bloco_minimo_estudo or len(dia_planejado_obj["itens"]) >= max_atividades_por_dia:
                    break
                if not candidatos_avanco_para_slots:
                    break
                
                proximo_teoria = candidatos_avanco_para_slots.pop(0)
                
                item_key = (data_atual_calendario.isoformat(), proximo_teoria['disciplina'], proximo_teoria['topico'], 'TEORIA')
                if existing_items_map.get(item_key) == 'planejado':
                    # Já está planejado para este dia, apenas remove da fila de avanço
                    if proximo_teoria in avanco_queue:
                        avanco_queue.remove(proximo_teoria)
                    continue

                tempo_a_alocar_teoria = min(bloco_teoria_ideal, tempo_restante_no_dia)
                
                if tempo_a_alocar_teoria >= bloco_minimo_estudo:
                    dia_planejado_obj["itens"].append({
                        "id": str(uuid.uuid4()), # ID para o frontend
                        "disciplina": proximo_teoria['disciplina'], 
                        "topico": proximo_teoria['topico'], 
                        "tempo_estimado_minutos": int(tempo_a_alocar_teoria),
                        "status": "planejado",
                        "tipo_estudo": "TEORIA"
                    })
                    tempo_restante_no_dia -= tempo_a_alocar_teoria
                    
                    if proximo_teoria in avanco_queue:
                        avanco_queue.remove(proximo_teoria)
                    
                    disciplinas_teoria_alocadas_hoje.add(proximo_teoria['disciplina'])
                    disciplinas_ultima_vez_estudadas[proximo_teoria['disciplina']] = data_atual_calendario
                    materias_teoria_alocadas_nesta_fase.append(proximo_teoria)

            # --- FASE 3: PREENCHER TEMPO RESTANTE (com mais Revisões ou Avanço) ---
            while tempo_restante_no_dia >= bloco_minimo_estudo:
                if max_atividades_por_dia is not None and len(dia_planejado_obj["itens"]) >= max_atividades_por_dia:
                    break
                
                proximo_item_adicional = None
                item_tipo = None
                item_tempo = 0

                # Prioriza revisões
                if revisao_queue:
                    temp_revisao = revisao_queue[0]
                    item_key_rev = (data_atual_calendario.isoformat(), temp_revisao['disciplina'], temp_revisao['topico'], 'REVISAO')
                    if existing_items_map.get(item_key_rev) == 'planejado': # Se já existe, não adiciona
                        revisao_queue.pop(0) # Apenas remove da fila
                        continue

                    desempenho_revisao_calculo = get_topic_performance(temp_revisao['disciplina'], temp_revisao['topico'], log_atividades)
                    if desempenho_revisao_calculo < 0: tempo_necessario_rev_add = 30
                    elif desempenho_revisao_calculo < 50: tempo_necessario_rev_add = 55
                    elif desempenho_revisao_calculo < 75: tempo_necessario_rev_add = 40
                    elif desempenho_revisao_calculo < 90: tempo_necessario_rev_add = 25
                    else: tempo_necessario_rev_add = 15
                    
                    tempo_a_alocar_add = min(tempo_necessario_rev_add, tempo_restante_no_dia)
                    
                    if tempo_a_alocar_add >= 15:
                        proximo_item_adicional = temp_revisao
                        item_tipo = "REVISAO"
                        item_tempo = int(tempo_a_alocar_add)
                        revisao_queue.pop(0) # Remove da fila
                        disciplinas_ultima_vez_estudadas[temp_revisao['disciplina']] = data_atual_calendario
                
                # Se não pegou revisão, tenta avanço (se não excedeu 2 matérias de teoria distintas e não repete a de ontem)
                if not proximo_item_adicional and avanco_queue:
                    candidato_avanco_add = None
                    for item_avanco_add in avanco_queue:
                        item_key_avanco = (data_atual_calendario.isoformat(), item_avanco_add['disciplina'], item_avanco_add['topico'], 'TEORIA')
                        if existing_items_map.get(item_key_avanco) == 'planejado': # Se já existe, não adiciona
                            continue # Continua buscando outro
                        
                        if item_avanco_add['disciplina'] not in disciplinas_teoria_alocadas_hoje:
                            ultima_data_estudo = disciplinas_ultima_vez_estudadas.get(item_avanco_add['disciplina'])
                            if ultima_data_estudo == data_atual_calendario - timedelta(days=1):
                                continue

                            candidato_avanco_add = item_avanco_add
                            break
                    
                    if candidato_avanco_add:
                        tempo_a_alocar_add = min(bloco_teoria_ideal, tempo_restante_no_dia)
                        
                        if tempo_a_alocar_add >= bloco_minimo_estudo:
                            proximo_item_adicional = candidato_avanco_add
                            item_tipo = "TEORIA"
                            item_tempo = int(tempo_a_alocar_add)
                            
                            if proximo_item_adicional in avanco_queue:
                                avanco_queue.remove(proximo_item_adicional)
                            disciplinas_teoria_alocadas_hoje.add(proximo_item_adicional['disciplina'])
                            disciplinas_ultima_vez_estudadas[proximo_item_adicional['disciplina']] = data_atual_calendario
                
                if proximo_item_adicional:
                    dia_planejado_obj["itens"].append({
                        "id": str(uuid.uuid4()), # ID para o frontend
                        "disciplina": proximo_item_adicional['disciplina'], 
                        "topico": proximo_item_adicional['topico'], 
                        "tempo_estimado_minutos": item_tempo,
                        "status": "planejado",
                        "tipo_estudo": item_tipo
                    })
                    tempo_restante_no_dia -= item_tempo
                else:
                    break

            if dia_planejado_obj["itens"]:
                planejamento_detalhado_gerado.append(dia_planejado_obj)

        data_atual_calendario += timedelta(days=1)
        
    plano['planejamento_detalhado'] = planejamento_detalhado_gerado
    write_json('planos_detalhes.json', planos_detalhes)
    return jsonify({"status": "Planejamento gerado com sucesso", "planejamento": planejamento_detalhado_gerado})


# --- Rotas para Simulados ---

@app.route('/api/simulados', methods=['GET'])
def get_simulados():
    """
    Recupera a lista de todos os simulados salvos.
    """
    simulados = read_json('simulados.json')
    # Ordena os simulados pela data, do mais recente para o mais antigo
    simulados_sorted = sorted(simulados, key=lambda x: x.get('date', '1970-01-01'), reverse=True)
    return jsonify(simulados_sorted)

@app.route('/api/simulados/criar', methods=['POST'])
def criar_simulado():
    """
    Cria e salva um novo registro de simulado.
    """
    dados_simulado = request.json
    if not dados_simulado or 'name' not in dados_simulado or 'subjects' not in dados_simulado:
        return jsonify({"error": "Dados do simulado incompletos."}), 400

    simulados = read_json('simulados.json')
    
    # Adiciona um ID único ao novo simulado
    dados_simulado['id'] = str(uuid.uuid4())
    
    simulados.append(dados_simulado)
    write_json('simulados.json', simulados)
    
    return jsonify({"status": "Simulado criado com sucesso!", "simulado": dados_simulado}), 201

@app.route('/api/simulados/remover/<simulado_id>', methods=['DELETE'])
def remover_simulado(simulado_id):
    """
    Remove um simulado pelo seu ID.
    """
    if not simulado_id:
        return jsonify({"error": "ID do simulado não fornecido."}), 400

    simulados = read_json('simulados.json')
    
    simulado_encontrado = next((s for s in simulados if s.get('id') == simulado_id), None)

    if not simulado_encontrado:
        return jsonify({"error": "Simulado não encontrado."}), 404

    simulados_filtrados = [s for s in simulados if s.get('id') != simulado_id]
    write_json('simulados.json', simulados_filtrados)
    
    return jsonify({"status": "Simulado removido com sucesso."}), 200


# Make sure this is at the very end of the file
if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5001, debug=True)