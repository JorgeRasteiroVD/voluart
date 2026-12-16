# VOLUART

Site institucional estático e multilingue, preparado para o repositório `JorgeRasteiroVD/voluart` e o GitHub Pages. HTML, CSS e JavaScript nativos, sem dependências npm. Um gerador local em Node.js produz as quatro versões a partir das mesmas fontes; o alojamento serve apenas ficheiros estáticos.

## Estrutura

- `_templates/index.html` é o único template das secções. As pastas com prefixo `_` não são publicadas pelo processamento Jekyll padrão do GitHub Pages.
- `index.html`, `en/index.html`, `es/index.html` e `fr/index.html` são gerados, com conteúdo, contactos e metadados completos no HTML inicial. Não os edite manualmente.
- `styles.css` contém a grelha, a tipografia e os estilos responsivos. O site continua legível com as fontes locais se a Manrope não carregar.
- `translations.js` contém os textos, metadados e legendas nas colunas PT, EN, ES e FR, por esta ordem. Os textos `data-t` são folhas de texto, sem HTML interno. Os textos portugueses do template são apenas uma referência; o gerador substitui-os pelas traduções.
- `site-config.js` centraliza os contactos, a morada, o endpoint opcional e a imagem social. Não deve conter credenciais privadas.
- `site.js` controla a navegação, as galerias, a compatibilidade dos URLs antigos, os vídeos e o contacto. A lista `GALLERIES` define a ordem das fotografias por álbum.
- `assets/images/` contém os WebP originais do kit, organizados por projeto e atelier. `assets/logo-voluart.png` é uma cópia do logótipo oficial e `assets/favicon.png` usa o recorte do símbolo original.
- `CNAME` identifica o domínio de produção. Inclua-o apenas na versão destinada a `voluart.com`.
- `robots.txt` e `sitemap.xml` também são gerados. O sitemap inclui apenas os quatro URLs canónicos; o `hreflang` recíproco está no HTML.

## Gerar e validar

As páginas comerciais são definidas em `service-content.mjs`, com colunas PT/EN/ES/FR, e usam `_templates/service.html`. Para acrescentar um serviço, adicione uma entrada com quatro URLs, textos e imagens. O gerador inclui automaticamente os URLs no sitemap e cria canonical, hreflang, BreadcrumbList e Service. Confirme a proveniência das imagens antes de as identificar como trabalhos executados; a composição de madeira e resina é apresentada como conceptual.

Depois de alterar o template, traduções, configuração, CSS ou JavaScript, execute com Node.js instalado, sem instalar pacotes:

```sh
node scripts/build.mjs
node scripts/build.mjs --check
python3 scripts/validate.py
```

O primeiro comando atualiza apenas os ficheiros gerados que mudaram. `--check` verifica se estão sincronizados, sem escrever. O validador usa apenas a biblioteca padrão de Python e Node.js. O gerador calcula a versão de cache dos recursos a partir do seu conteúdo.

## Ver localmente

Execute, na raiz do projeto:

```sh
python3 -m http.server 8123 --bind 127.0.0.1
```

Abra [a versão local](http://127.0.0.1:8123/), ou `/en/`, `/es/` e `/fr/`. É necessário servir a raiz por HTTP, pois os recursos e links usam caminhos a partir da raiz.

O idioma depende exclusivamente da página visitada. Não há deteção automática pelo navegador nem preferência guardada. O seletor usa links reais e mantém a secção durante a navegação com JavaScript. Sem JavaScript, as quatro páginas, traduções, links e contactos essenciais continuam acessíveis.

Os URLs antigos, como `/?lang=fr#projects`, encaminham por JavaScript para `/fr/#projects`, preservando os restantes parâmetros. Não são redirecionamentos HTTP 301, pois o GitHub Pages não disponibiliza regras de redirecionamento por query string. Não são usados em links, canonicals ou sitemap.

## Ativar o contacto

1. Os contactos são definidos em `site-config.js`: `email`, `phone`, `whatsapp` e `instagram`. Sem endpoint, os botões abrem a aplicação de email do visitante com destinatário e assunto no idioma da página. `whatsapp` aceita o número em formato internacional com indicativo. Volte a gerar as páginas após alterar a configuração.
2. Para passar a receber pedidos através de um formulário, crie um formulário no Formspree, verifique o email de destino e copie o URL HTTPS do endpoint (formato `https://formspree.io/f/ID`). Substitua `FORM_ENDPOINT_PLACEHOLDER` em `formEndpoint`, em `site-config.js`. O URL público do formulário não é uma chave de API.
3. Disponibilize a política de privacidade aprovada e preencha `privacyPolicy` com o respetivo endereço. Confirme que a política cobre os dados recolhidos, a finalidade, o prestador de envio e os contactos relevantes antes de ativar a recolha em produção.
4. Envie um pedido de teste e confirme a receção efetiva. Sem endpoint, o formulário fica oculto e o site usa o email configurado ou mostra o aviso de configuração. A mensagem de sucesso só aparece após uma resposta de sucesso do serviço.

[Guia de formulários do Formspree](https://formspree.io/html/)

O texto da morada é definido em `location`; os campos postais estruturados ficam em `address`. O link «Como chegar» abre o Google Maps com esse endereço. Não é apresentado como loja aberta ao público. A imagem social reutiliza o panorama existente de madeira e resina, sem alterar ou recortar as peças, com dimensões e ALT traduzido nos metadados.

## Adicionar vídeos

A secção e os links ficam ocultos enquanto `VIDEOS` estiver vazio. Coloque o MP4, o poster e, quando houver fala, as legendas WebVTT em `assets/videos/`. Adicione um objeto a `VIDEOS` em `site.js`:

```js
{
  src: "assets/videos/atelier.mp4",
  poster: "assets/videos/atelier.webp",
  title: { pt: "No atelier", en: "In the workshop", es: "En el taller", fr: "À l’atelier" },
  captions: [{ src: "assets/videos/atelier-pt.vtt", lang: "pt-PT", label: "Português" }],
}
```

Para um embed externo, use `embed` com o URL HTTPS de incorporação em vez de `src`, mantenha o poster local e confirme as implicações de privacidade do fornecedor. O iframe só é inserido quando o visitante escolhe reproduzir o vídeo.

## Publicar no GitHub Pages

1. Gere, valide e reveja a nova versão antes de a enviar para a branch de publicação. Inclua os HTML gerados, `robots.txt` e `sitemap.xml`, além das fontes e recursos alterados. `VOLUART_kit_site/` é material de origem e não deve ser adicionado. Num repositório que já publica de `main`, um push para essa branch pode substituir a página pública. O GitHub Pages não executa o gerador Node.js: os ficheiros gerados devem acompanhar a publicação.
2. Para publicação pela raiz, confirme **Settings → Pages → Build and deployment → Deploy from a branch → main → / (root)**. Se optar por `/docs`, mova em conjunto os ficheiros HTML/CSS/JS, `assets/` e, quando aplicável, `CNAME` para `docs/`, depois selecione essa pasta.
3. Na migração para `voluart.com`, confirme primeiro o domínio em **Settings → Pages → Custom domain**. Se a configuração atual já estiver operacional, reutilize-a. Se for necessário editar DNS na AMEN, aponte `voluart.com` para os quatro registos A do GitHub Pages (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`) e `www` por CNAME para `jorgerasteirovd.github.io`. Preserve os registos de email. O ficheiro `CNAME` não substitui estes passos.
4. Confirme a publicação no separador **Actions**, verifique a abertura do domínio e ative **Enforce HTTPS** quando o certificado estiver disponível. Se publicar noutro endereço, ajuste também os URLs absolutos de canonical, Open Graph e JSON-LD no HTML.

[Publicação a partir de uma branch](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [Domínio personalizado e HTTPS](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)

Os URLs de produção são `https://voluart.com/`, `https://voluart.com/en/`, `https://voluart.com/es/` e `https://voluart.com/fr/`. Cada versão tem canonical próprio e as mesmas cinco referências `hreflang`: `pt-PT`, `en`, `es`, `fr` e `x-default` para a raiz portuguesa.

Após uma publicação autorizada, confirme ou crie a propriedade de domínio no Google Search Console, submeta `https://voluart.com/sitemap.xml` e inspecione os quatro URLs. A verificação de propriedade requer acesso do titular; não foram adicionados códigos de verificação fictícios. Valide também os dados estruturados e as pré-visualizações sociais públicas. A indexação e os formatos de apresentação não são garantidos.

## Checklist de validação

- Confirmar menu, âncoras, secção ativa e navegação por teclado em 1440, 1024, 768, 375 e 320 px.
- Testar PT, EN, ES e FR com e sem JavaScript, título, descrição, contactos, textos alternativos e seletor por links. Confirmar que o idioma do navegador ou armazenamento anterior não altera o URL visitado.
- Confirmar que a abertura destaca as duas colunas, que as quatro miniaturas trocam a fotografia principal e que o pedido por email tem o destinatário e o assunto esperado em cada idioma.
- Abrir os três álbuns de projetos e o do atelier. Verificar miniaturas, contador, foco, setas, Escape e gesto horizontal num dispositivo tátil.
- Confirmar que o álbum de cada projeto contém apenas as respetivas imagens e que os caminhos funcionam também nas subpastas linguísticas.
- Verificar ausência de vídeos e contactos por preencher. Com o endpoint configurado, testar campos obrigatórios, estado de envio, erro, sucesso e receção do pedido.
- Verificar foco visível, link de salto e preferência por movimento reduzido.
