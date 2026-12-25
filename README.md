<img src="assets/banner.png" alt="turkpatent-mcp: yapay zeka asistanınızdan marka araştırması" width="100%">

# turkpatent-mcp

Yapay zeka asistanınızdan TÜRKPATENT marka araştırması yapmanızı sağlayan MCP sunucusu. Claude Code, Claude Desktop, Codex ve stdio destekleyen diğer MCP istemcileriyle kullanılabilir.

> "Trendiol diye bir marka almak istiyorum, e-ticaret yapacağım (NACE 47.91). Benzeri var mı?"

Tanıtım sitesi: https://bahri-hirfanoglu.github.io/turkpatent-mcp/

Resmi bir TÜRKPATENT ürünü değildir ve kurumla bir bağlantısı yoktur.

## Neler yapabilir?

| Araç | Ne yapar? |
|---|---|
| `search_trademarks` | Marka adına veya sahibine göre arar, Nice sınıfı ya da NACE koduyla filtreler |
| `find_similar_trademarks` | Benzer yazılan ve okunan markaları tarar, 0-100 arası puanla sıralar |
| `get_trademark` | Başvuru numarasıyla sahip, sınıflar, mal/hizmet listesi ve işlem geçmişini getirir |
| `nace_to_nice` | NACE faaliyet kodları için Nice sınıfı önerir |

## Gereksinimler

- Node.js 20 veya üzeri
- Google Chrome (arka planda çalışır, pencere açılmaz)

## Kurulum

```bash
git clone https://github.com/bahri-hirfanoglu/turkpatent-mcp.git
cd turkpatent-mcp
npm install
```

Aşağıdaki örneklerde `/tam/yol/turkpatent-mcp` yerine projeyi indirdiğiniz klasörü yazın.

### Claude Code

```bash
claude mcp add -s user turkpatent -- node /tam/yol/turkpatent-mcp/index.js
```

### Claude Desktop

`claude_desktop_config.json` dosyasına ekleyin:

```json
{
  "mcpServers": {
    "turkpatent": {
      "command": "node",
      "args": ["/tam/yol/turkpatent-mcp/index.js"]
    }
  }
}
```

Windows'ta yolu `C:/projeler/turkpatent-mcp/index.js` gibi düz eğik çizgiyle yazın.

### Codex

`~/.codex/config.toml` dosyasına ekleyin:

```toml
[mcp_servers.turkpatent]
command = "node"
args = ["/tam/yol/turkpatent-mcp/index.js"]
tool_timeout_sec = 120
```

## Örnek sorular

- "Mavi Deniz adında restoran markası var mı?"
- "Şu şirketin üzerine kayıtlı markaları listele."
- "2026/016213 numaralı başvuru hangi aşamada?"
- "NACE 62.01 için hangi Nice sınıflarında başvuru yapmalıyım?"

## Araç parametreleri

**`search_trademarks`**: `name` veya `owner` zorunludur.

| Parametre | Açıklama |
|---|---|
| `name` | Marka adı |
| `owner` | Başvuru sahibi |
| `match` | `contains` (varsayılan), `starts_with` veya `exact`. Sahip aramasında `contains`, `starts_with` gibi çalışır |
| `nice` | Nice sınıfları, örn. `[9, 42]` |
| `nace` | NACE kodları, örn. `["47.91"]` |
| `limit` | En fazla kayıt sayısı, 1-100 (varsayılan 20) |

**`find_similar_trademarks`**: `name` (zorunlu), `nice`, `nace`, `limit`

**`get_trademark`**: `applicationNo` (zorunlu), örn. `2026/016213`

**`nace_to_nice`**: `nace` (zorunlu), örn. `["62.01", "47.91"]`

## Nasıl çalışır?

TÜRKPATENT'in herkese açık bir API'si olmadığı için sunucu, bilgisayarınızdaki Chrome ile [resmi araştırma sayfasındaki](https://www.turkpatent.gov.tr/arastirma-yap?form=trademark) formu doldurur ve dönen sonucu okur. İstekleri sıraya koyar, siteye paralel yük bindirmez. Captcha çözmez ve güvenlik doğrulamasını atlatmaz: site doğrulama isterse araç hata döner.

## Bilinen sınırlar

- **Benzerlik taraması her şeyi kapsamaz.** TÜRKPATENT'te bulanık arama yoktur. Araç en çok 6 farklı sorgu dener ve her birinin ilk 20 kaydına bakar. Eksik kalan varsa sonuçta `incomplete: true` döner. Benzer kayıt çıkmaması, markanın boşta olduğu anlamına gelmez.
- **NACE eşlemesi öneridir.** Markalar NACE ile değil Nice sınıflarıyla tescillenir ve ikisi arasında resmi bir tablo yoktur. Eşlemeyi kendi mal/hizmet listenizle doğrulayın.
- **`status` boş gelebilir.** Site birçok kayıtta durum bilgisi vermez. Bu, markanın geçersiz olduğunu göstermez.
- `T/02568` gibi tanınmış marka kayıtları aramada çıkar ama detayları açılamaz.
- Logo benzerliği, patent ve tasarım araması yoktur.
- Site arayüzü değişirse araçlar güncellenene kadar çalışmayabilir.

## Yasal uyarı

Sonuçlar bilgilendirme amaçlıdır, hukuki görüş değildir. Başvurudan önce bir marka vekiline danışın. Aracı makul sıklıkta ve TÜRKPATENT'in kullanım koşullarına uygun kullanmak sizin sorumluluğunuzdadır.

## Geliştirme

```bash
npm test
```

Testler ağ bağlantısı gerektirmez. Hata bildirimleri ve katkılar için issue veya pull request açabilirsiniz.

## Lisans

[MIT](LICENSE)
