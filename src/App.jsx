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

const STEPS = [
  { number: '01', title: 'Опишите идею', text: 'Одно-два предложения о том, что хотите получить.' },
  { number: '02', title: 'Соберите основу', text: 'Orbit предложит структуру, тексты и стиль.' },
  { number: '03', title: 'Заберите результат', text: 'Код готов — публикуйте и развивайте.' },
];

export default function App() {
  return (
    <main className="app-shell">
      <div className="glow" aria-hidden="true" />

      <header className="topbar">
        <a className="brand" href="#home">Orbit<span>.</span></a>
        <nav aria-label="Основная навигация">
          <a href="#features">Возможности</a>
          <a href="#about">О проекте</a>
        </nav>
        <button className="login" type="button">Войти</button>
      </header>

      <section className="hero" id="home">
        <p className="eyebrow">Ваши идеи — без границ</p>
        <h1>
          Создавайте<br />
          <span>что угодно.</span>
        </h1>
        <p className="subhead">
          От первой идеи до готового приложения. Всё начинается с простого разговора.
        </p>
        <div className="hero-actions">
          <button className="primary" type="button">
            Начать проект <span aria-hidden="true">↗</span>
          </button>
          <a className="ghost" href="#features">Как это работает</a>
        </div>
      </section>

      <section className="steps" aria-label="Как это работает">
        <ol className="steps-list">
          {STEPS.map((step) => (
            <li className="step" key={step.number}>
              <span className="step-number" aria-hidden="true">{step.number}</span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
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

      <section className="cta">
        <h2>Готовы начать?</h2>
        <p>Первый проект занимает меньше времени, чем чашка кофе.</p>
        <button className="primary" type="button">
          Создать проект <span aria-hidden="true">↗</span>
        </button>
      </section>

      <footer id="about">Сделано вокруг вашей идеи.</footer>
    </main>
  );
}
