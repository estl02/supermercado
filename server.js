require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { sequelize } = require('./src/models');
const { carregarUsuario, exigirLogin } = require('./src/middleware/auth');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));


app.use(carregarUsuario);
app.use(require('./src/routes/auth'));
app.use(exigirLogin, require('./src/routes/loja'));
app.use(exigirLogin, require('./src/routes/crud'));

app.use((req, res) => res.status(404).render('erro', { titulo: 'Não encontrado', mensagem: 'Página não encontrada.' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('erro', { titulo: 'Erro', mensagem: 'Ocorreu um erro interno.' });
});

const PORT = process.env.PORT || 3000;
sequelize
  .sync({ alter: process.env.DB_ALTER === 'true' })
  .then(() => app.listen(PORT, () => console.log(`Rodando em http://localhost:${PORT}`)))
  .catch((e) => { console.error('Falha ao conectar/sincronizar o banco:', e.message); process.exit(1); });
