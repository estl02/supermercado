const express = require('express');
const models = require('../models');
const resources = require('../resources');
const { pode } = require('../permissoes');
const { autorizar } = require('../middleware/auth');

const router = express.Router();
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const camposDe = (r, u) => r.fields.filter((f) => !f.soAdmin || u.papel === 'admin');
const escopo = (r, u) => (r.escopo ? r.escopo(u) : {});
const vazio = (v) => v === undefined || v === null || String(v).trim() === '';

async function carregarRefs(campos) {
  const refs = {};
  for (const f of campos) {
    if (f.type !== 'ref' && f.type !== 'multiref') continue;
    const itens = await models[f.model].findAll({ order: [['id', 'ASC']] });
    refs[f.name] = itens.map((i) => ({ value: String(i[f.valueKey || 'id']), label: f.labelFn(i) }));
  }
  return refs;
}

function celula(f, linha, refs) {
  const v = linha[f.name];
  if (f.type === 'multiref') return (linha[f.name] || []).map((x) => x.nome).join(', ') || '—';
  if (f.type === 'ref') {
    const o = (refs[f.name] || []).find((o) => o.value === String(v));
    return o ? o.label : v ?? '—';
  }
  if (f.type === 'checkbox') return v ? 'Sim' : 'Não';
  return vazio(v) ? '—' : String(v);
}

function mensagensDeErro(e) {
  if (e.name === 'SequelizeUniqueConstraintError') return ['Já existe um registro com esse valor único (ex.: CPF, ou cliente que já possui carrinho/parceria).'];
  if (e.name === 'SequelizeForeignKeyConstraintError') return ['Referência inválida ou registro em uso por outro cadastro.'];
  if (e.name === 'SequelizeValidationError') return e.errors.map((x) => x.message);
  if (e.name === 'SequelizeDatabaseError') return ['Algum valor informado é inválido.'];
  return null;
}

// Converte o corpo do formulário em dados do model
function lerCorpo(campos, body, criando) {
  const dados = {}, multi = {}, faltando = [];
  for (const f of campos) {
    const v = body[f.name];
    if (f.type === 'multiref') { multi[f.name] = [].concat(v || []).map(Number); continue; }
    if (f.type === 'checkbox') { dados[f.name] = v === 'on'; continue; }
    if (f.type === 'password') {
      if (!vazio(v)) dados[f.name] = v;
      else if (criando && f.required) faltando.push(f.label);
      continue;
    }
    if (vazio(v)) {
      if (f.required) faltando.push(f.label);
      dados[f.name] = null;
    } else dados[f.name] = v;
  }
  return { dados, multi, faltando };
}

function valoresDoRegistro(campos, reg) {
  const v = {};
  for (const f of campos) {
    if (f.type === 'multiref') v[f.name] = (reg[f.name] || []).map((x) => String(x.id));
    else if (f.type === 'password') v[f.name] = '';
    else v[f.name] = reg[f.name];
  }
  return v;
}

for (const r of Object.values(resources)) {
  const base = '/' + r.slug;
  const M = models[r.model];
  const guard = (acao) => autorizar(r.slug, acao);

  const naoEncontrado = (res) =>
    res.status(404).render('erro', { titulo: 'Não encontrado', mensagem: 'Registro não encontrado.' });

  const renderForm = async (res, u, { valores, erros = [], editando, id, status = 200 }) => {
    const campos = camposDe(r, u);
    const refs = await carregarRefs(campos);
    res.status(status).render('form', { titulo: `${editando ? 'Editar' : 'Novo'} ${r.singular.toLowerCase()}`, r, campos, refs, valores, erros, editando, id });
  };

  // LISTAR
  router.get(base, guard('listar'), async (req, res, next) => {
    try {
      const u = req.usuario;
      const colunas = camposDe(r, u).filter((f) => f.lista);
      const linhas = await M.findAll({ where: escopo(r, u), include: r.include || [], order: [['id', 'ASC']] });
      const refs = await carregarRefs(colunas);
      res.render('lista', {
        titulo: r.plural, r, colunas, linhas,
        celula: (f, l) => celula(f, l, refs),
        pode: (a) => pode(u.papel, r.slug, a),
      });
    } catch (e) { next(e); }
  });

  // CRIAR (formulário)
  router.get(base + '/novo', guard('criar'), async (req, res, next) => {
    try { await renderForm(res, req.usuario, { valores: {}, editando: false }); } catch (e) { next(e); }
  });

  // CRIAR (salvar)
  router.post(base, guard('criar'), async (req, res, next) => {
    const campos = camposDe(r, req.usuario);
    const { dados, multi, faltando } = lerCorpo(campos, req.body, true);
    try {
      if (faltando.length) throw Object.assign(new Error('x'), { name: 'SequelizeValidationError', errors: faltando.map((l) => ({ message: `${l} é obrigatório` })) });
      await models.sequelize.transaction(async (t) => {
        const reg = await M.create(dados, { transaction: t });
        for (const [nome, ids] of Object.entries(multi)) await reg['set' + cap(nome)](ids, { transaction: t });
      });
      res.redirect(`${base}?msg=${encodeURIComponent(r.singular + ' criado com sucesso')}`);
    } catch (e) {
      const erros = mensagensDeErro(e);
      if (!erros) return next(e);
      const valores = { ...req.body, ...Object.fromEntries(Object.entries(multi).map(([k, v]) => [k, v.map(String)])) };
      valores.exclusivo = dados.exclusivo;
      renderForm(res, req.usuario, { valores, erros, editando: false, status: 400 }).catch(next);
    }
  });

  const buscar = (req, campos) =>
    M.findOne({
      where: { id: req.params.id, ...escopo(r, req.usuario) },
      include: campos.filter((f) => f.type === 'multiref').map((f) => f.name),
    });

  // EDITAR (formulário)
  router.get(base + '/:id/editar', guard('editar'), async (req, res, next) => {
    try {
      const campos = camposDe(r, req.usuario);
      const reg = await buscar(req, campos);
      if (!reg) return naoEncontrado(res);
      await renderForm(res, req.usuario, { valores: valoresDoRegistro(campos, reg), editando: true, id: reg.id });
    } catch (e) { next(e); }
  });

  // EDITAR (salvar)
  router.post(base + '/:id', guard('editar'), async (req, res, next) => {
    const campos = camposDe(r, req.usuario);
    const { dados, multi, faltando } = lerCorpo(campos, req.body, false);
    try {
      const reg = await buscar(req, campos);
      if (!reg) return naoEncontrado(res);
      if (faltando.length) throw Object.assign(new Error('x'), { name: 'SequelizeValidationError', errors: faltando.map((l) => ({ message: `${l} é obrigatório` })) });
      await models.sequelize.transaction(async (t) => {
        await reg.update(dados, { transaction: t });
        for (const [nome, ids] of Object.entries(multi)) await reg['set' + cap(nome)](ids, { transaction: t });
      });
      res.redirect(`${base}?msg=${encodeURIComponent(r.singular + ' atualizado com sucesso')}`);
    } catch (e) {
      const erros = mensagensDeErro(e);
      if (!erros) return next(e);
      const valores = { ...req.body, ...Object.fromEntries(Object.entries(multi).map(([k, v]) => [k, v.map(String)])) };
      valores.exclusivo = dados.exclusivo;
      renderForm(res, req.usuario, { valores, erros, editando: true, id: req.params.id, status: 400 }).catch(next);
    }
  });

  // EXCLUIR
  router.post(base + '/:id/excluir', guard('excluir'), async (req, res, next) => {
    try {
      const reg = await M.findOne({ where: { id: req.params.id, ...escopo(r, req.usuario) } });
      if (!reg) return naoEncontrado(res);
      if (r.slug === 'clientes' && reg.id === req.usuario.id) {
        return res.redirect(`${base}?msg=${encodeURIComponent('Você não pode excluir a própria conta')}`);
      }
      await reg.destroy();
      res.redirect(`${base}?msg=${encodeURIComponent(r.singular + ' excluído')}`);
    } catch (e) {
      const erros = mensagensDeErro(e);
      if (erros) return res.redirect(`${base}?msg=${encodeURIComponent('Não foi possível excluir: ' + erros[0])}`);
      next(e);
    }
  });
}

module.exports = router;
