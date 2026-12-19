const lessons = [
  { title: "Quanto sobrou no mês?", file: "quanto-sobrou" },
  {
    title: "Como funciona a reserva de emergência?",
    file: "reserva-emergencia",
  },
];

export function LandingLearningSection() {
  return (
    <section
      aria-labelledby="landing-learning-heading"
      id="aprender"
      className="scroll-mt-20 border-y border-white/10 bg-[#08192a] text-slate-50"
    >
      <div className="mx-auto max-w-[82rem] px-5 py-14 sm:px-8 sm:py-20 lg:px-14">
        <p className="text-sm font-semibold text-emerald-200">
          Aprenda em vídeo
        </p>
        <h2
          id="landing-learning-heading"
          className="mt-2 max-w-3xl text-balance text-3xl font-semibold tracking-tight sm:text-5xl"
        >
          Comece com uma aula rápida.
        </h2>
        <div className="mt-7 grid gap-5 sm:grid-cols-2">
          {lessons.map(({ title, file }) => (
            <article
              key={file}
              className="min-w-0 rounded-2xl border border-white/15 bg-[#10283a] p-3 shadow-lg shadow-black/15 sm:p-5"
            >
              <h3 className="px-1 pt-1 pb-3 text-base font-semibold sm:text-xl">
                {title}
              </h3>
              <video
                aria-label={title}
                className="block aspect-video w-full rounded-xl bg-[#0c1b2c] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-200"
                controls
                playsInline
                preload="none"
                poster={`/videos/${file}.webp`}
              >
                <source src={`/videos/${file}.mp4`} type="video/mp4" />
                <track
                  kind="captions"
                  src={`/videos/${file}.pt-BR.vtt`}
                  srcLang="pt-BR"
                  label="Português (Brasil)"
                />
              </video>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
