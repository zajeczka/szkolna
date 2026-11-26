# Szkolny helpdesk

Prosty projekt szkolnego systemu zgłoszeń. Backend jest napisany w Pythonie (Flask), a strona w HTML, CSS i JavaScript. Zgłoszenia zapisują się w `data/tickets.json`, a konta użytkowników w prywatnym pliku `data/users.json`.

Nazwy własnych funkcji, zmiennych, klas CSS i identyfikatorów strony są po polsku. Nazwy pól JSON, adresów API i poleceń uruchamiania pozostają takie jak wcześniej, aby zapisane zgłoszenia i uruchamianie projektu działały bez zmian.

## Pliki projektu

- `app.py` — serwer Python i obsługa zgłoszeń.
- `public/index.html` — zawartość strony.
- `public/style.css` — wygląd strony.
- `public/app.js` — działanie formularza, listy i panelu administratora.
- `data/tickets.json` — zapisane zgłoszenia.
- `data/users.json` — konta użytkowników i zahashowane hasła; plik jest pomijany przez Git.
- `requirements.txt` — lista potrzebnych dodatków Pythona.

## Uruchomienie na Windows

1. Zainstaluj Pythona.
2. Otwórz terminal w folderze projektu.
3. Zainstaluj potrzebny dodatek:

```powershell
python -m pip install -r requirements.txt
```

4. Uruchom stronę:

```powershell
python app.py
```

5. Otwórz w przeglądarce adres http://127.0.0.1:5000.

Hasło administratora na początek to `admin123`. Własne hasło możesz ustawić w PowerShell:

```powershell
$env:ADMIN_PASSWORD = "moje-haslo"
python app.py
```

## Co potrafi strona?

- Użytkownik może utworzyć konto i zalogować się. Hasło w pliku danych jest zapisane jako bezpieczny skrót, a nie zwykły tekst.
- Zgłoszenie można dodać tylko po zalogowaniu. Użytkownik widzi swoje zgłoszenia, a administrator wszystkie i nazwę osoby zgłaszającej.
- Po zmianie statusu na „Zamknięte” zgłoszenie pojawia się na koncie autora. Lista odświeża się automatycznie co 10 sekund.
- Autor może ocenić zamknięte zgłoszenie raz: 👍 „Pomogło” albo 👎 „Nie pomogło”. Administrator widzi ocenę przy zgłoszeniu.
- Przyjmuje zgłoszenie z tytułem, opisem, salą i priorytetem.
- Pokazuje listę zgłoszeń i pozwala je wyszukiwać.
- Licznik „Aktywne zgłoszenia” zmniejsza się po rozwiązaniu sprawy, a licznik „Rozwiązane” rośnie.
- Pozwala administratorowi zmienić status, oznaczyć zgłoszenie jako rozwiązane przyciskiem albo je usunąć.
- W panelu administratora są gotowe odpowiedzi. Kliknięcie wstawia tekst do pola komentarza; komentarz można zapisać przy zgłoszeniu.
- Pozwala ustawić status „Krytyczne”. Jeśli zgłoszenie krytyczne czeka ponad 24 godziny bez zmiany statusu, zostaje oznaczone na czerwono i przeniesione na początek listy.

Sesje logowania są przechowywane do czasu wyłączenia lub ponownego uruchomienia serwera. Po restarcie należy zalogować się ponownie. Dotychczasowe zgłoszenia, które nie miały konta autora, pozostają widoczne administratorowi, ale nie można ich przypisać automatycznie do nowego konta.
