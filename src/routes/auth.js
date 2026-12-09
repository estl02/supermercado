const express = require('express');
const bcrypt = require('bcryptjs');
const { Cliente } = require('../models');
const { emitirToken } = require('../middleware/auth');

const router = express.Router();

router.get('/login', (req, res) => {
  if (req.usuario) return res.redirect('/');
  res.render('login', { titulo: 'Entrar', erro: null, cpf: '' });
});

router.post('/login', async (req, res, next) => {
  try {
    const cpf = String(req.body.cpf || '').replace(/\D/g, '');
    const u = await Cliente.findOne({ where: { cpf } });
    const ok = u && (await bcrypt.compare(String(req.body.senha || ''), u.senha));
    if (!ok) return res.status(401).render('login', { titulo: 'Entrar', erro: 'CPF ou senha inválidos.', cpf: req.body.cpf || '' });
    emitirToken(res, u);
    res.redirect('/');
  } catch (e) { next(e); }
});

router.get('/registrar', (req, res) => res.render('registrar', { titulo: 'Criar conta', erros: [], v: {} }));

router.post('/registrar', async (req, res, next) => {
  const { nome, telefone, cpf, endereco, cartaoLoja, senha } = req.body;
  try {
    // papel fixo "cliente": cadastro público nunca cria perfis administrativos
    const u = await Cliente.create({ nome, telefone, cpf, endereco, cartaoLoja, senha, papel: 'cliente' });
    emitirToken(res, u);
    res.redirect('/');
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') e.errors = [{ message: 'Já existe uma conta com este CPF.' }];
    if (e.errors) return res.status(400).render('registrar', { titulo: 'Criar conta', erros: e.errors.map((x) => x.message), v: req.body });
    next(e);
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.redirect('/login');
});

module.exports = router;
