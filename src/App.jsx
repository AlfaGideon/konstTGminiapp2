import React from 'react';

const ADVANTAGES = [
  {
    icon: '✦',
    title: 'Просто',
    text: 'Опишите идею словами — остальное соберётся само, без кода и настроек.',
  },
  {
    icon: '◉',
    title: 'Свободно',
    text: 'Меняйте структуру, стиль и логику в любой момент: проект растёт вместе с вами.',
  },
  {
    icon: '↗',
    title: 'Ваше',
    text: 'Готовый результат — ваш: забирайте код, публикуйте и развивайте дальше.',
  },
];

export default function App() {
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home">Orbit<span>.</span></a>
        <nav aria-label="Основная навигация">
          <a href="#features">Возможности</a>
          <a href="#about">О проекте</a>
        </nav>
        <button className="login" type="button">Войти</button>
      </header>

      <section className="hero" id="home">
        <p className="eyebrow">ВАШИ ИДЕИ — БЕЗ ГРАНИЦ</p>
        <h1>Создавайте<br /><span>что угодно.</span></h1>
        <p className="subhead">От первой идеи до готового приложения. Всё начинается с простого разговора.</p>
        <button className="primary" type="button">Начать проект <span aria-hidden="true">↗</span></button>
      </section>

      <section className="advantages" id="features" aria-labelledby="advantages-title">
        <h2 className="advantages-title" id="advantages-title">Три причины попробовать</h2>
        <div className="advantages-grid">
          {ADVANTAGES.map((item) => (
            <article className="advantage" key={item.title}>
              <b aria-hidden="true">{item.icon}</b>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <footer id="about">Сделано вокруг вашей идеи.</footer>
    </main>
  );
}
