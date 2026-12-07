# OpenShelf

Samostatná verze 12 pro statický webhosting. Vstupní stránkou je `index.html`. HTML, CSS, JavaScript, katalog, obálky i písma jsou součástí projektu. Web spustíte bez sestavování, účtu OpenAI nebo API klíče.

## GitHub Pages

1. Rozbalte ZIP do kořene místní kopie svého repozitáře. Vedle souboru `index.html` mají být složky `assets`, `css` a `js` i soubor `.nojekyll`.
2. Přidejte rozbalené soubory do Gitu, vytvořte commit a odešlete ho na GitHub. Můžete použít i GitHub Desktop.
3. V repozitáři otevřete **Settings → Pages**. V části **Build and deployment** nastavte **Source** na **Deploy from a branch**.
4. Vyberte větev s webem (obvykle `main`), složku **/(root)** a klikněte na **Save**. Po zveřejnění otevřete adresu uvedenou v nastavení Pages.

[Dokumentace GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Běžný webhosting

Nahrajte rozbalený obsah do veřejné složky hostingu nebo do jejího podadresáře. Zachovejte názvy souborů a strukturu složek. Web používá relativní cesty. Na veřejné doméně zapněte HTTPS, aby fungovala registrace čtenářských účtů.

## Otevření na počítači

Pro rychlou prohlídku otevřete po rozbalení `index.html` v prohlížeči. Pokud chcete vyzkoušet i režim webhostingu, můžete v této složce spustit jednoduchý server s Pythonem 3.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Otevřete `http://127.0.0.1:8000/`. Server ukončíte stiskem Ctrl+C.

## Přenos polic na novou adresu

Čtenářské účty, vlastní police a fajfky přečtených knih si web ukládá do prohlížeče pro danou adresu. Na nové doméně proto začnete s výchozím obsahem.

Vlastní polici přenesete z původního webu přes **Moje police → Sdílet polici**. Na nové adrese zvolte **Nahrát polici** a vyberte uložený soubor JSON. Přenese se seznam knih na polici, jejich rozmístění, skupiny i trasy spojení. Fajfky přečtených knih zůstávají součástí původního čtenářského profilu.

## Zdroje

Údaje o obálkách, textech a čtenářských mapách najdete v `assets/zdroje.txt`. Licence k písmu je v `assets/fonts/LICENCE-Noto.txt`.
