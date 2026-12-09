const express = require('express');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { Carrinho, Evento, ClienteParceiro, PRODUTOS, ALIAS } = require('../models');

const router = express.Router();
const TITULOS = { comida: 'Comidas', bebida: 'Bebidas', limpeza: 'Limpeza', utensilio: 'Utensílios e panelas' };
const hoje = () => new Date().toISOString().slice(0, 10);
const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const detalhe = (tipo, i) => ({
  comida: `${Number(i.pesoKg)} kg`,
  bebida: `${Number(i.volumeLitros)} L`,
  limpeza: `Anvisa: ${i.registroAnvisa}`,
  utensilio: i.material,
}[tipo]);

const meuCarrinho = async (u) => (await Carrinho.findOrCreate({ where: { clienteCpf: u.cpf } }))[0];

/* ------------------------------------------------------------------ Loja */
router.get('/', (req, res) => res.render('home', { titulo: 'Início' }));

router.get('/loja', async (req, res, next) => {
  try {
    const grupos = [];
    for (const [tipo, Modelo] of Object.entries(PRODUTOS)) {
      const itens = await Modelo.findAll({
        where: { carrinhoId: null, estoque: { [Op.gt]: 0 }, dataValidade: { [Op.gte]: hoje() } },
        order: [['nome', 'ASC']],
      });
      grupos.push({ tipo, titulo: TITULOS[tipo], itens });
    }
    res.render('loja', { titulo: 'Loja', grupos, detalhe, brl });
  } catch (e) { next(e); }
});

router.post('/loja/adicionar/:tipo/:id', async (req, res, next) => {
  try {
    const Modelo = PRODUTOS[req.params.tipo];
    if (!Modelo) return res.redirect('/loja');
    const carrinho = await meuCarrinho(req.usuario);
    const [n] = await Modelo.update({ carrinhoId: carrinho.id }, { where: { id: req.params.id, carrinhoId: null } });
    res.redirect('/loja?msg=' + encodeURIComponent(n ? 'Produto adicionado ao carrinho' : 'Produto indisponível'));
  } catch (e) { next(e); }
});

/* -------------------------------------------------------------- Carrinho */
router.get('/carrinho', async (req, res, next) => {
  try {
    const carrinho = await meuCarrinho(req.usuario);
    const itens = [];
    for (const [tipo, Modelo] of Object.entries(PRODUTOS)) {
      const lista = await Modelo.findAll({ where: { carrinhoId: carrinho.id } });
      lista.forEach((i) => itens.push({ tipo, id: i.id, nome: i.nome, marca: i.marca, info: detalhe(tipo, i), preco: Number(i.preco) }));
    }
    const total = itens.reduce((s, i) => s + i.preco, 0);
    res.render('carrinho', { titulo: 'Meu carrinho', carrinho, itens, total, brl });
  } catch (e) { next(e); }
});

router.post('/carrinho/remover/:tipo/:id', async (req, res, next) => {
  try {
    const Modelo = PRODUTOS[req.params.tipo];
    const carrinho = await meuCarrinho(req.usuario);
    if (Modelo) await Modelo.update({ carrinhoId: null }, { where: { id: req.params.id, carrinhoId: carrinho.id } });
    res.redirect('/carrinho?msg=' + encodeURIComponent('Produto removido'));
  } catch (e) { next(e); }
});

/* ------------------------------------------------------------- Promoções */
const incluirTudo = Object.values(ALIAS);

function itensComDesconto(ev) {
  const d = Number(ev.desconto);
  const out = [];
  for (const [tipo, alias] of Object.entries(ALIAS)) {
    (ev[alias] || []).forEach((i) => out.push({
      tipo: TITULOS[tipo].split(' (')[0], nome: i.nome, marca: i.marca,
      original: brl(i.preco), final: brl(Number(i.preco) * (1 - d / 100)),
    }));
  }
  return out;
}

router.get('/promocoes', async (req, res, next) => {
  try {
    const eventos = await Evento.findAll({ order: [['data', 'ASC']] });
    res.render('promocoes', { titulo: 'Promoções', eventos });
  } catch (e) { next(e); }
});

router.get('/promocoes/:id', async (req, res, next) => {
  try {
    const ev = await Evento.findByPk(req.params.id, { include: incluirTudo });
    if (!ev) return res.status(404).render('erro', { titulo: 'Não encontrado', mensagem: 'Evento não encontrado.' });
    if (!ev.exclusivo) return res.render('promocao', { titulo: ev.nome, ev, itens: itensComDesconto(ev), bloqueado: false, ehParceiro: true, erro: null });
    const parceiro = await ClienteParceiro.findOne({ where: { clienteCpf: req.usuario.cpf } });
    res.render('promocao', { titulo: ev.nome, ev, itens: [], bloqueado: true, ehParceiro: Boolean(parceiro), erro: null });
  } catch (e) { next(e); }
});

// Evento exclusivo: valida a senha única do cliente parceiro
router.post('/promocoes/:id/acesso', async (req, res, next) => {
  try {
    const ev = await Evento.findByPk(req.params.id, { include: incluirTudo });
    if (!ev) return res.status(404).render('erro', { titulo: 'Não encontrado', mensagem: 'Evento não encontrado.' });
    const parceiro = await ClienteParceiro.findOne({ where: { clienteCpf: req.usuario.cpf } });
    const ok = parceiro && (await bcrypt.compare(String(req.body.senhaEvento || ''), parceiro.senhaEvento));
    if (!ok) return res.status(403).render('promocao', { titulo: ev.nome, ev, itens: [], bloqueado: true, ehParceiro: Boolean(parceiro), erro: 'Senha de parceiro incorreta.' });
    res.render('promocao', { titulo: ev.nome, ev, itens: itensComDesconto(ev), bloqueado: false, ehParceiro: true, erro: null });
  } catch (e) { next(e); }
});

module.exports = router;
