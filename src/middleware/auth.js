const jwt = require('jsonwebtoken');
const { Cliente } = require('../models');
const { pode, menuPara } = require('../permissoes');

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('Defina JWT_SECRET em produção');
}
const SECRET = process.env.JWT_SECRET || 'dev-secret-troque-isto';

function emitirToken(res, usuario) {
  const token = jwt.sign({ id: usuario.id }, SECRET, { expiresIn: '2h' });
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 2 * 60 * 60 * 1000,
  });
}

// Roda em toda requisição: identifica o usuário (relendo o papel do banco)
async function carregarUsuario(req, res, next) {
  res.locals.usuario = null;
  res.locals.menu = { itens: [], gestao: [] };
  res.locals.msg = req.query.msg || null;
  const token = req.cookies && req.cookies.token;
  if (!token) return next();
  try {
    const { id } = jwt.verify(token, SECRET);
    const u = await Cliente.findByPk(id);
    if (u) {
      req.usuario = u;
      res.locals.usuario = u;
      res.locals.menu = menuPara(u.papel);
    }
  } catch (_) {
    /* token inválido/expirado: segue como visitante */
  }
  next();
}

const exigirLogin = (req, res, next) => (req.usuario ? next() : res.redirect('/login'));

// Autorização: só passa se o papel do usuário permite a ação no recurso
const autorizar = (recurso, acao) => (req, res, next) => {
  if (!req.usuario) return res.redirect('/login');
  if (!pode(req.usuario.papel, recurso, acao)) {
    return res.status(403).render('erro', {
      titulo: 'Acesso negado',
      mensagem: 'Seu perfil não tem permissão para acessar esta tela.',
    });
  }
  next();
};

module.exports = { carregarUsuario, exigirLogin, autorizar, emitirToken };
