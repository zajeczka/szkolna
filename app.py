"""Serwer szkolnego helpdesku."""

import json
import os
import secrets
from datetime import datetime
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.exceptions import HTTPException


# Ustawienia aplikacji.
aplikacja = Flask(__name__)
PLIK_ZGLOSZEN = Path(__file__).parent / "data" / "tickets.json"
PLIK_UZYTKOWNIKOW = Path(__file__).parent / "data" / "users.json"
HASLO_ADMINA = os.environ.get("ADMIN_PASSWORD", "admin123")
SESJE = {}
DOZWOLONE_STATUSY = [
    "Oczekujące",
    "W trakcie",
    "Rozwiązane",
    "Krytyczne",
    "Zamknięte",
]
LIMIT_GODZIN_SLA = 24


def wczytaj_zgloszenia():
    """Wczytaj zgłoszenia z pliku JSON."""
    PLIK_ZGLOSZEN.parent.mkdir(exist_ok=True)

    if not PLIK_ZGLOSZEN.exists():
        PLIK_ZGLOSZEN.write_text("[]", encoding="utf-8")

    # utf-8-sig odczyta także plik z BOM dodanym przez PowerShell.
    return json.loads(PLIK_ZGLOSZEN.read_text(encoding="utf-8-sig"))


def zapisz_zgloszenia(zgloszenia):
    """Zapisz zgłoszenia do pliku JSON."""
    PLIK_ZGLOSZEN.write_text(
        json.dumps(zgloszenia, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def wczytaj_uzytkownikow():
    PLIK_ZGLOSZEN.parent.mkdir(exist_ok=True)
    if not PLIK_UZYTKOWNIKOW.exists():
        PLIK_UZYTKOWNIKOW.write_text("[]", encoding="utf-8")
    return json.loads(PLIK_UZYTKOWNIKOW.read_text(encoding="utf-8-sig"))


def zapisz_uzytkownikow(uzytkownicy):
    PLIK_UZYTKOWNIKOW.write_text(
        json.dumps(uzytkownicy, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def przygotuj_zgloszenie_publiczne(zgloszenie):
    """Usuń prywatne dane przed wysłaniem zgłoszenia do przeglądarki."""
    return {
        klucz: wartosc
        for klucz, wartosc in zgloszenie.items()
        if klucz not in ["authorTokenHash", "userId"]
    }


def pobierz_sesje():
    token = request.headers.get("Authorization", "").removeprefix("Bearer ")
    return SESJE.get(token)


def czy_admin_zalogowany():
    sesja = pobierz_sesje()
    return bool(sesja and sesja.get("role") == "admin")


@aplikacja.get("/")
def strona_glowna():
    return send_from_directory("public", "index.html")


@aplikacja.get("/<path:nazwa_pliku>")
def wyswietl_plik_strony(nazwa_pliku):
    return send_from_directory("public", nazwa_pliku)


@aplikacja.errorhandler(Exception)
def obsluz_blad(blad):
    """Zwróć błędy API w formacie JSON."""
    if not request.path.startswith("/api/"):
        if isinstance(blad, HTTPException):
            return blad

        aplikacja.logger.exception("Błąd podczas wyświetlania strony")
        return "Wystąpił błąd serwera.", 500

    if isinstance(blad, HTTPException):
        return jsonify({"error": blad.description}), blad.code

    aplikacja.logger.exception("Błąd podczas obsługi API")
    return jsonify(
        {"error": "Nie udało się odczytać zgłoszeń. Sprawdź plik data/tickets.json."}
    ), 500


@aplikacja.get("/api/tickets")
def pokaz_liste_zgloszen():
    sesja = pobierz_sesje()
    if not sesja:
        return jsonify({"error": "Zaloguj się, aby zobaczyć zgłoszenia."}), 401

    zgloszenia = wczytaj_zgloszenia()
    if sesja["role"] != "admin":
        zgloszenia = [
            zgloszenie for zgloszenie in zgloszenia
            if zgloszenie.get("userId") == sesja["userId"]
        ]
    teraz = datetime.now().astimezone()

    # Sprawdź, czy zgłoszenie krytyczne czeka bez zmiany statusu ponad dobę.
    for zgloszenie in zgloszenia:
        data_zmiany = zgloszenie.get("statusChangedAt") or zgloszenie.get(
            "createdAt"
        )

        try:
            czas_zmiany = datetime.fromisoformat(data_zmiany)
            if czas_zmiany.tzinfo is None:
                czas_zmiany = czas_zmiany.astimezone()
            liczba_godzin = (teraz - czas_zmiany).total_seconds() / 3600
        except (TypeError, ValueError):
            liczba_godzin = 0

        zgloszenie["slaOverdue"] = (
            zgloszenie["status"] == "Krytyczne"
            and liczba_godzin >= LIMIT_GODZIN_SLA
        )

    # Zgłoszenia krytyczne po terminie trafiają na górę listy.
    zgloszenia.sort(
        key=lambda zgloszenie: (
            zgloszenie["slaOverdue"],
            zgloszenie.get("statusChangedAt")
            or zgloszenie.get("createdAt", ""),
        ),
        reverse=True,
    )
    return jsonify(
        [przygotuj_zgloszenie_publiczne(zgloszenie) for zgloszenie in zgloszenia]
    )


@aplikacja.post("/api/tickets")
def dodaj_zgloszenie():
    sesja = pobierz_sesje()
    if not sesja or sesja.get("role") != "user":
        return jsonify({"error": "Zaloguj się na konto użytkownika, aby dodać zgłoszenie."}), 401

    dane = request.get_json(silent=True) or {}
    tytul = str(dane.get("title", "")).strip()[:100]
    opis = str(dane.get("description", "")).strip()[:1000]
    sala = str(dane.get("room", "")).strip()[:40]
    priorytet = dane.get("priority")

    if (
        not tytul
        or not opis
        or not sala
        or priorytet not in ["Niski", "Średni", "Wysoki"]
    ):
        return jsonify({"error": "Uzupełnij tytuł, opis, salę i priorytet."}), 400

    teraz = datetime.now().astimezone().isoformat()
    zgloszenie = {
        "id": secrets.token_hex(8),
        "title": tytul,
        "description": opis,
        "room": sala,
        "priority": priorytet,
        "status": "Oczekujące",
        "createdAt": teraz,
        "statusChangedAt": teraz,
        "userId": sesja["userId"],
        "authorName": sesja["name"],
    }

    zgloszenia = wczytaj_zgloszenia()
    zgloszenia.append(zgloszenie)
    zapisz_zgloszenia(zgloszenia)
    return jsonify(przygotuj_zgloszenie_publiczne(zgloszenie)), 201


@aplikacja.post("/api/admin/login")
def zaloguj_admina():
    dane = request.get_json(silent=True) or {}

    if dane.get("password") != HASLO_ADMINA:
        return jsonify({"error": "Nieprawidłowe hasło."}), 401

    token = secrets.token_hex(24)
    SESJE[token] = {"role": "admin", "name": "Administrator"}
    return jsonify({"token": token, "role": "admin", "name": "Administrator"})


@aplikacja.post("/api/users/register")
def zarejestruj_uzytkownika():
    dane = request.get_json(silent=True) or {}
    nazwa = str(dane.get("name", "")).strip()[:40]
    haslo = str(dane.get("password", ""))
    if len(nazwa) < 2 or len(haslo) < 6:
        return jsonify({"error": "Podaj nazwę (min. 2 znaki) i hasło (min. 6 znaków)."}), 400

    uzytkownicy = wczytaj_uzytkownikow()
    if any(u["name"].casefold() == nazwa.casefold() for u in uzytkownicy):
        return jsonify({"error": "Konto o takiej nazwie już istnieje."}), 409

    uzytkownik = {
        "id": secrets.token_hex(12),
        "name": nazwa,
        "passwordHash": generate_password_hash(haslo),
    }
    uzytkownicy.append(uzytkownik)
    zapisz_uzytkownikow(uzytkownicy)
    token = secrets.token_hex(32)
    SESJE[token] = {"role": "user", "userId": uzytkownik["id"], "name": nazwa}
    return jsonify({"token": token, "role": "user", "name": nazwa}), 201


@aplikacja.post("/api/users/login")
def zaloguj_uzytkownika():
    dane = request.get_json(silent=True) or {}
    nazwa = str(dane.get("name", "")).strip()
    haslo = str(dane.get("password", ""))
    uzytkownik = next(
        (u for u in wczytaj_uzytkownikow() if u["name"].casefold() == nazwa.casefold()),
        None,
    )
    if not uzytkownik or not check_password_hash(uzytkownik["passwordHash"], haslo):
        return jsonify({"error": "Nieprawidłowa nazwa użytkownika lub hasło."}), 401
    token = secrets.token_hex(32)
    SESJE[token] = {"role": "user", "userId": uzytkownik["id"], "name": uzytkownik["name"]}
    return jsonify({"token": token, "role": "user", "name": uzytkownik["name"]})


@aplikacja.get("/api/me")
def pokaz_zalogowanego():
    sesja = pobierz_sesje()
    if not sesja:
        return jsonify({"error": "Brak aktywnego logowania."}), 401
    return jsonify({"role": sesja["role"], "name": sesja["name"]})


@aplikacja.post("/api/logout")
def wyloguj():
    token = request.headers.get("Authorization", "").removeprefix("Bearer ")
    SESJE.pop(token, None)
    return jsonify({"ok": True})


@aplikacja.post("/api/tickets/<id_zgloszenia>/rating")
def zapisz_ocene_zgloszenia(id_zgloszenia):
    sesja = pobierz_sesje()
    if not sesja or sesja.get("role") != "user":
        return jsonify({"error": "Zaloguj się na swoje konto, aby ocenić zgłoszenie."}), 401
    dane = request.get_json(silent=True) or {}
    ocena = dane.get("rating")

    if ocena not in ["pomoglo", "nie-pomoglo"]:
        return jsonify({"error": "Nieprawidłowa ocena."}), 400

    zgloszenia = wczytaj_zgloszenia()
    zgloszenie = next(
        (element for element in zgloszenia if element["id"] == id_zgloszenia),
        None,
    )

    if zgloszenie is None:
        return jsonify({"error": "Nie znaleziono zgłoszenia."}), 404

    if zgloszenie.get("status") not in ["Zamknięte", "Rozwiązane"]:
        return jsonify({"error": "Oceniać można tylko zamknięte zgłoszenia."}), 400

    if zgloszenie.get("userId") != sesja["userId"]:
        return jsonify({"error": "To zgłoszenie nie należy do Twojego konta."}), 403

    if zgloszenie.get("feedback"):
        return jsonify({"error": "Ocena została już zapisana."}), 409

    zgloszenie["feedback"] = {
        "rating": ocena,
        "createdAt": datetime.now().astimezone().isoformat(),
    }
    zapisz_zgloszenia(zgloszenia)
    return jsonify(przygotuj_zgloszenie_publiczne(zgloszenie))


@aplikacja.route("/api/tickets/<id_zgloszenia>", methods=["PATCH", "DELETE"])
def edytuj_zgloszenie(id_zgloszenia):
    if not czy_admin_zalogowany():
        return jsonify({"error": "Zaloguj się jako administrator."}), 401

    zgloszenia = wczytaj_zgloszenia()
    zgloszenie = next(
        (element for element in zgloszenia if element["id"] == id_zgloszenia),
        None,
    )

    if zgloszenie is None:
        return jsonify({"error": "Nie znaleziono zgłoszenia."}), 404

    if request.method == "DELETE":
        zgloszenia.remove(zgloszenie)
        zapisz_zgloszenia(zgloszenia)
        return jsonify({"ok": True})

    dane = request.get_json(silent=True) or {}
    teraz = datetime.now().astimezone().isoformat()

    if "status" in dane:
        if dane["status"] not in DOZWOLONE_STATUSY:
            return jsonify({"error": "Nieprawidłowy status."}), 400

        zgloszenie["status"] = dane["status"]
        zgloszenie["statusChangedAt"] = teraz

    if "comment" in dane:
        tresc_komentarza = str(dane["comment"]).strip()[:1000]
        if not tresc_komentarza:
            return jsonify({"error": "Wpisz treść komentarza."}), 400

        zgloszenie.setdefault("comments", []).append(
            {
                "text": tresc_komentarza,
                "createdAt": teraz,
            }
        )

    if "status" not in dane and "comment" not in dane:
        return jsonify({"error": "Brak zmian do zapisania."}), 400

    zapisz_zgloszenia(zgloszenia)
    return jsonify(przygotuj_zgloszenie_publiczne(zgloszenie))


if __name__ == "__main__":
    print("Helpdesk działa pod adresem http://127.0.0.1:5000")
    aplikacja.run(debug=True, port=int(os.environ.get("PORT", "5000")))
