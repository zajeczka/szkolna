// Skrót do pobierania elementów strony po ich identyfikatorze.
const pobierzElement = (identyfikator) =>
  document.getElementById(identyfikator);

let zgloszenia = [];
let tokenSesji = sessionStorage.getItem("helpdeskToken") || "";
let rolaKonta = sessionStorage.getItem("helpdeskRole") || "";
let nazwaKonta = sessionStorage.getItem("helpdeskName") || "";
let trybRejestracji = false;

const STANY = [
  "Oczekujące",
  "W trakcie",
  "Krytyczne",
  "Zamknięte",
  "Rozwiązane",
];
const STANY_ZAMKNIETE = ["Zamknięte", "Rozwiązane"];
const SZYBKIE_ODPOWIEDZI = {
  przyjeto:
    "Dziękujemy za zgłoszenie. Zajmiemy się nim w najbliższym czasie.",
  realizacja:
    "Zgłoszenie jest w trakcie realizacji. Prosimy o cierpliwość.",
  serwis:
    "Czekamy na serwis zewnętrzny. Poinformujemy o postępach.",
  rozwiazano:
    "Problem został rozwiązany. Prosimy o sprawdzenie sprzętu.",
};


// Zabezpiecza tekst przed wstawieniem go jako kod HTML.
function zabezpieczHtml(tekst) {
  const znakiSpecjalne = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  return String(tekst).replace(/[&<>"']/g, (znak) => znakiSpecjalne[znak]);
}


// Wysyła zapytanie do serwera i zwraca jego odpowiedź.
async function wyslijZapytanie(adres, opcje = {}) {
  const naglowki = { ...opcje.headers };

  if (opcje.body) {
    naglowki["Content-Type"] = "application/json";
  }

  if (tokenSesji) {
    naglowki.Authorization = `Bearer ${tokenSesji}`;
  }

  const odpowiedz = await fetch(adres, { ...opcje, headers: naglowki });
  const typZawartosci = odpowiedz.headers.get("content-type") || "";

  if (!typZawartosci.includes("application/json")) {
    throw new Error(
      "Serwer zwrócił stronę HTML zamiast danych. Zatrzymaj go przez Ctrl+C i uruchom ponownie poleceniem: python app.py",
    );
  }

  const wynik = await odpowiedz.json();
  if (!odpowiedz.ok) {
    throw new Error(wynik.error || "Wystąpił błąd.");
  }

  return wynik;
}


function pobierzKlaseStanu(stan) {
  if (stan === "W trakcie") return "wtrakcie";
  if (stan === "Rozwiązane") return "rozwiazane";
  if (stan === "Krytyczne") return "krytyczne";
  if (stan === "Zamknięte") return "zamkniete";
  return "oczekujace";
}


// Pokazuje zgłoszenia i aktualizuje liczniki.
function pokazZgloszenia() {
  const szukanyTekst = pobierzElement("szukaj").value.toLowerCase();
  const wybranyStan = pobierzElement("filtrStatusu").value;

  const widoczneZgloszenia = zgloszenia.filter((zgloszenie) => {
    const pasujeStan =
      wybranyStan === "Aktywne"
        ? !STANY_ZAMKNIETE.includes(zgloszenie.status)
        : wybranyStan === "Wszystkie" || zgloszenie.status === wybranyStan;
    const tekstZgloszenia =
      `${zgloszenie.title} ${zgloszenie.description} ${zgloszenie.room}`.toLowerCase();

    return pasujeStan && tekstZgloszenia.includes(szukanyTekst);
  });

  const liczbaAktywnych = zgloszenia.filter(
    (zgloszenie) => !STANY_ZAMKNIETE.includes(zgloszenie.status),
  ).length;

  pobierzElement("licznikWszystkich").textContent = liczbaAktywnych;
  pobierzElement("licznikOczekujacych").textContent = zgloszenia.filter(
    (zgloszenie) => zgloszenie.status === "Oczekujące",
  ).length;
  pobierzElement("licznikRozwiazanych").textContent = zgloszenia.filter(
    (zgloszenie) => STANY_ZAMKNIETE.includes(zgloszenie.status),
  ).length;
  pobierzElement("licznikListy").textContent = widoczneZgloszenia.length;

  if (widoczneZgloszenia.length === 0) {
    const komunikat = zgloszenia.length
      ? "Brak zgłoszeń dla tych filtrów"
      : "Brak zgłoszeń — dodaj pierwsze!";

    pobierzElement("listaZgloszen").innerHTML = `
      <div class="pusty-wynik">
        <span>▤</span>
        <strong>${komunikat}</strong>
      </div>`;
    return;
  }

  pobierzElement("listaZgloszen").innerHTML = widoczneZgloszenia
    .map((zgloszenie) => utworzHtmlZgloszenia(zgloszenie))
    .join("");
}


function utworzHtmlZgloszenia(zgloszenie) {
  const dataUtworzenia = new Date(zgloszenie.createdAt).toLocaleDateString("pl-PL");
  const klasaStanu = pobierzKlaseStanu(zgloszenie.status);
  const klasaZaleglosci = zgloszenie.slaOverdue ? " zgloszenie-zalegle" : "";
  const czyZamkniete = STANY_ZAMKNIETE.includes(zgloszenie.status);
  const komunikatSla = zgloszenie.slaOverdue
    ? '<span class="ostrzezenie-sla">SLA przekroczone · ponad 24 godz.</span>'
    : "";

  const trescOceny = zgloszenie.feedback?.rating === "pomoglo"
    ? "👍 Pomogło"
    : "👎 Nie pomogło";
  const panelOcenyAutora = czyZamkniete && rolaKonta === "user"
    ? zgloszenie.feedback
      ? `<p class="ocena-zapisana">Dziękujemy za ocenę: <strong>${trescOceny}</strong></p>`
      : `
        <section class="panel-oceny" aria-label="Oceń rozwiązanie zgłoszenia">
          <p>Czy rozwiązanie problemu pomogło?</p>
          <button type="button" data-ocena="pomoglo" data-zgloszenie="${zgloszenie.id}">
            👍 Pomogło
          </button>
          <button type="button" data-ocena="nie-pomoglo" data-zgloszenie="${zgloszenie.id}">
            👎 Nie pomogło
          </button>
        </section>`
    : "";

  const ocenaWidocznaDlaAdmina = rolaKonta === "admin" && zgloszenie.feedback
    ? `<p class="ocena-admina">Ocena autora: <strong>${trescOceny}</strong></p>`
    : "";

  const listaKomentarzy = (zgloszenie.comments || [])
    .map(
      (komentarz) => `
        <article class="wpis-komentarza">
          <p>${zabezpieczHtml(komentarz.text)}</p>
          <time datetime="${zabezpieczHtml(komentarz.createdAt)}">
            ${new Date(komentarz.createdAt).toLocaleString("pl-PL")}
          </time>
        </article>`,
    )
    .join("");
  const autorZgloszenia = rolaKonta === "admin" && zgloszenie.authorName
    ? `<p class="autor-zgloszenia">Zgłaszający: <strong>${zabezpieczHtml(zgloszenie.authorName)}</strong></p>`
    : "";

  const narzedziaAdmina = rolaKonta === "admin"
    ? `
      <div class="panel-admina">
        <div class="sterowanie-zgloszeniem">
          <select aria-label="Status zgłoszenia" data-stan="${zgloszenie.id}">
            ${STANY.map(
              (stan) => `
                <option ${stan === zgloszenie.status ? "selected" : ""}>
                  ${stan}
                </option>`,
            ).join("")}
          </select>
          ${
            !czyZamkniete
              ? `<button class="przycisk-rozwiazania" data-rozwiaz="${zgloszenie.id}">
                  Zamknij zgłoszenie
                </button>`
              : ""
          }
          <button data-usun="${zgloszenie.id}">Usuń</button>
        </div>

        <div class="formularz-odpowiedzi">
          <label for="wiadomosc-${zgloszenie.id}">Komentarz administratora</label>
          <textarea
            id="wiadomosc-${zgloszenie.id}"
            data-wiadomosc="${zgloszenie.id}"
            rows="2"
            maxlength="1000"
            placeholder="Wpisz wiadomość dla zgłaszającego..."
          ></textarea>

          <div class="szybkie-odpowiedzi" aria-label="Szybkie odpowiedzi">
            <button type="button" data-szablon="przyjeto">Przyjęto</button>
            <button type="button" data-szablon="realizacja">W trakcie</button>
            <button type="button" data-szablon="serwis">Czekamy na serwis</button>
            <button type="button" data-szablon="rozwiazano">Rozwiązano</button>
          </div>

          <button
            class="przycisk-dodaj-komentarz"
            type="button"
            data-zapisz-komentarz="${zgloszenie.id}"
          >
            Dodaj komentarz
          </button>
        </div>
      </div>`
    : "";

  return `
    <article class="zgloszenie${klasaZaleglosci}">
      <div class="naglowek-zgloszenia">
        <div class="tytul-zgloszenia">${zabezpieczHtml(zgloszenie.title)}</div>
        <div class="etykiety-zgloszenia">
          <span class="stan stan-${klasaStanu}">
            ${zabezpieczHtml(zgloszenie.status)}
          </span>
          ${komunikatSla}
        </div>
      </div>
      ${autorZgloszenia}
      ${ocenaWidocznaDlaAdmina}
      <p class="opis-zgloszenia">${zabezpieczHtml(zgloszenie.description)}</p>
      <div class="szczegoly-zgloszenia">
        <span>⌖ ${zabezpieczHtml(zgloszenie.room)}</span>
        <span class="priorytet priorytet-${zabezpieczHtml(zgloszenie.priority)}">
          ● ${zabezpieczHtml(zgloszenie.priority)}
        </span>
        <span>${dataUtworzenia}</span>
      </div>
      ${listaKomentarzy ? `<div class="lista-komentarzy">${listaKomentarzy}</div>` : ""}
      ${panelOcenyAutora}
      ${narzedziaAdmina}
    </article>`;
}


async function wczytajZgloszenia() {
  try {
    zgloszenia = await wyslijZapytanie("/api/tickets");
    pokazZgloszenia();
  } catch (blad) {
    pobierzElement("listaZgloszen").innerHTML = `
      <div class="pusty-wynik">
        <strong>${zabezpieczHtml(blad.message)}</strong>
      </div>`;
  }
}


function pokazPrzyciskiAdmina(czyZalogowany) {
  pobierzElement("otworzPanelAdmina").classList.toggle("ukryty", czyZalogowany);
  pobierzElement("wyloguj").classList.toggle("ukryty", !czyZalogowany);
  pobierzElement("statusKonta").classList.toggle("ukryty", !czyZalogowany);
  pobierzElement("statusKonta").textContent = czyZalogowany
    ? `${rolaKonta === "admin" ? "Administrator" : "Konto"}: ${nazwaKonta}`
    : "";
  pobierzElement("panelLogowania").classList.toggle("ukryty", czyZalogowany);
  pobierzElement("statystykiZgloszen").hidden = !czyZalogowany;
  pobierzElement("obszarZgloszen").classList.toggle("ukryty", !czyZalogowany);
}


function ustawTrybKonta(rejestracja) {
  trybRejestracji = rejestracja;
  pobierzElement("naglowekLogowania").textContent = rejestracja
    ? "Utwórz konto użytkownika"
    : "Zaloguj się, aby zgłosić problem";
  pobierzElement("przyciskFormularzaKonta").textContent = rejestracja
    ? "Utwórz konto"
    : "Zaloguj się";
  pobierzElement("przyciskLogowania").classList.toggle("aktywny", !rejestracja);
  pobierzElement("przyciskRejestracji").classList.toggle("aktywny", rejestracja);
  pobierzElement("hasloUzytkownika").autocomplete = rejestracja
    ? "new-password"
    : "current-password";
  pobierzElement("komunikatUzytkownika").textContent = rejestracja
    ? "Hasło musi mieć co najmniej 6 znaków."
    : "";
}


function zapiszSesje(wynik) {
  tokenSesji = wynik.token;
  rolaKonta = wynik.role;
  nazwaKonta = wynik.name;
  sessionStorage.setItem("helpdeskToken", tokenSesji);
  sessionStorage.setItem("helpdeskRole", rolaKonta);
  sessionStorage.setItem("helpdeskName", nazwaKonta);
  if (rolaKonta === "user") pobierzElement("filtrStatusu").value = "Wszystkie";
  pokazPrzyciskiAdmina(true);
}


// Wysyłanie nowego zgłoszenia.
pobierzElement("formularzZgloszenia").addEventListener(
  "submit",
  async (zdarzenie) => {
    zdarzenie.preventDefault();

    const formularz = zdarzenie.currentTarget;
    const komunikat = pobierzElement("komunikatFormularza");
    const przycisk = formularz.querySelector('button[type="submit"]');
    const daneFormularza = Object.fromEntries(new FormData(formularz));

    komunikat.style.color = "";
    komunikat.textContent = "Wysyłanie…";
    przycisk.disabled = true;

    try {
      await wyslijZapytanie("/api/tickets", {
        method: "POST",
        body: JSON.stringify(daneFormularza),
      });

      formularz.reset();
      pobierzElement("priorytet").value = "Średni";
      komunikat.textContent = "Zgłoszenie wysłane. Dziękujemy!";
      await wczytajZgloszenia();
    } catch (blad) {
      komunikat.style.color = "#b45252";
      komunikat.textContent = blad.message;
    } finally {
      przycisk.disabled = false;
    }
  },
);


// Logowanie lub tworzenie konta użytkownika.
pobierzElement("przyciskLogowania").addEventListener("click", () => ustawTrybKonta(false));
pobierzElement("przyciskRejestracji").addEventListener("click", () => ustawTrybKonta(true));
pobierzElement("formularzUzytkownika").addEventListener("submit", async (zdarzenie) => {
  zdarzenie.preventDefault();
  const komunikat = pobierzElement("komunikatUzytkownika");
  komunikat.style.color = "";
  komunikat.textContent = "Chwileczkę…";
  const dane = {
    name: pobierzElement("nazwaUzytkownika").value.trim(),
    password: pobierzElement("hasloUzytkownika").value,
  };
  try {
    const wynik = await wyslijZapytanie(
      trybRejestracji ? "/api/users/register" : "/api/users/login",
      { method: "POST", body: JSON.stringify(dane) },
    );
    zapiszSesje(wynik);
    pobierzElement("formularzUzytkownika").reset();
    await wczytajZgloszenia();
  } catch (blad) {
    komunikat.style.color = "#e58d87";
    komunikat.textContent = blad.message;
  }
});


// Wyszukiwanie, filtrowanie i odświeżanie listy.
pobierzElement("szukaj").addEventListener("input", pokazZgloszenia);
pobierzElement("filtrStatusu").addEventListener("change", pokazZgloszenia);
pobierzElement("odswiezListe").addEventListener("click", wczytajZgloszenia);


// Otwieranie i zamykanie okna administratora.
pobierzElement("otworzPanelAdmina").addEventListener("click", () => {
  pobierzElement("oknoAdmina").showModal();
});

pobierzElement("zamknijOkno").addEventListener("click", () => {
  pobierzElement("oknoAdmina").close();
});

pobierzElement("oknoAdmina").addEventListener("click", (zdarzenie) => {
  if (zdarzenie.target === pobierzElement("oknoAdmina")) {
    pobierzElement("oknoAdmina").close();
  }
});


// Logowanie administratora.
pobierzElement("formularzAdmina").addEventListener(
  "submit",
  async (zdarzenie) => {
    zdarzenie.preventDefault();

    const komunikat = pobierzElement("komunikatLogowania");
    komunikat.style.color = "";
    komunikat.textContent = "";

    try {
      const wynik = await wyslijZapytanie("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ password: pobierzElement("hasloAdmina").value }),
      });

      zapiszSesje(wynik);
      pobierzElement("oknoAdmina").close();
      pobierzElement("formularzAdmina").reset();
      pokazPrzyciskiAdmina(true);
      await wczytajZgloszenia();
    } catch (blad) {
      komunikat.style.color = "#b45252";
      komunikat.textContent = blad.message;
    }
  },
);


// Wylogowanie administratora.
pobierzElement("wyloguj").addEventListener("click", () => {
  wyslijZapytanie("/api/logout", { method: "POST" }).catch(() => {});
  tokenSesji = "";
  rolaKonta = "";
  nazwaKonta = "";
  ["helpdeskToken", "helpdeskRole", "helpdeskName"].forEach((klucz) =>
    sessionStorage.removeItem(klucz),
  );
  zgloszenia = [];
  pokazPrzyciskiAdmina(false);
  ustawTrybKonta(false);
});


// Zmiana statusu zgłoszenia.
pobierzElement("listaZgloszen").addEventListener("change", async (zdarzenie) => {
  const idZgloszenia = zdarzenie.target.dataset.stan;
  if (!idZgloszenia) return;

  try {
    await wyslijZapytanie(`/api/tickets/${idZgloszenia}`, {
      method: "PATCH",
      body: JSON.stringify({ status: zdarzenie.target.value }),
    });
    if (STANY_ZAMKNIETE.includes(zdarzenie.target.value)) {
      pobierzElement("filtrStatusu").value = "Aktywne";
    }
    await wczytajZgloszenia();
  } catch (blad) {
    alert(blad.message);
  }
});


// Usuwanie zgłoszenia.
pobierzElement("listaZgloszen").addEventListener("click", async (zdarzenie) => {
  const idOcenianegoZgloszenia = zdarzenie.target.dataset.zgloszenie;
  const wybranaOcena = zdarzenie.target.dataset.ocena;

  if (idOcenianegoZgloszenia && wybranaOcena) {
    try {
      await wyslijZapytanie(
        `/api/tickets/${idOcenianegoZgloszenia}/rating`,
        {
          method: "POST",
          body: JSON.stringify({
            rating: wybranaOcena,
          }),
        },
      );
      await wczytajZgloszenia();
    } catch (blad) {
      alert(blad.message);
    }
    return;
  }

  const przyciskSzablonu = zdarzenie.target.closest("[data-szablon]");
  if (przyciskSzablonu) {
    const formularz = przyciskSzablonu.closest(".zgloszenie");
    const poleWiadomosci = formularz.querySelector("[data-wiadomosc]");
    poleWiadomosci.value =
      SZYBKIE_ODPOWIEDZI[przyciskSzablonu.dataset.szablon];
    poleWiadomosci.focus();
    return;
  }

  const idDoRozwiazania = zdarzenie.target.dataset.rozwiaz;
  const idDoUsuniecia = zdarzenie.target.dataset.usun;
  const idDoKomentarza = zdarzenie.target.dataset.zapiszKomentarz;

  try {
    if (idDoRozwiazania) {
      await wyslijZapytanie(`/api/tickets/${idDoRozwiazania}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "Zamknięte" }),
      });
      pobierzElement("filtrStatusu").value = "Aktywne";
    } else if (idDoUsuniecia) {
      await wyslijZapytanie(`/api/tickets/${idDoUsuniecia}`, {
        method: "DELETE",
      });
    } else if (idDoKomentarza) {
      const formularz = zdarzenie.target.closest(".zgloszenie");
      const poleWiadomosci = formularz.querySelector("[data-wiadomosc]");
      const tresc = poleWiadomosci.value.trim();

      if (!tresc) {
        alert("Najpierw wpisz lub wybierz treść komentarza.");
        return;
      }

      await wyslijZapytanie(`/api/tickets/${idDoKomentarza}`, {
        method: "PATCH",
        body: JSON.stringify({ comment: tresc }),
      });
    } else {
      return;
    }

    await wczytajZgloszenia();
  } catch (blad) {
    alert(blad.message);
  }
});


async function przywrocSesje() {
  if (!tokenSesji) {
    pokazPrzyciskiAdmina(false);
    return;
  }
  try {
    const sesja = await wyslijZapytanie("/api/me");
    rolaKonta = sesja.role;
    nazwaKonta = sesja.name;
    if (rolaKonta === "user") pobierzElement("filtrStatusu").value = "Wszystkie";
    sessionStorage.setItem("helpdeskRole", rolaKonta);
    sessionStorage.setItem("helpdeskName", nazwaKonta);
    pokazPrzyciskiAdmina(true);
    await wczytajZgloszenia();
  } catch {
    tokenSesji = "";
    rolaKonta = "";
    nazwaKonta = "";
    ["helpdeskToken", "helpdeskRole", "helpdeskName"].forEach((klucz) =>
      sessionStorage.removeItem(klucz),
    );
    pokazPrzyciskiAdmina(false);
  }
}

pokazPrzyciskiAdmina(false);
przywrocSesje();
setInterval(() => {
  if (tokenSesji && !document.hidden) wczytajZgloszenia();
}, 10000);
