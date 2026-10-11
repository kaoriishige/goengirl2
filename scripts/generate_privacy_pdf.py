import fitz

clean_html = """<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  body {
    font-family: sans-serif;
    color: #1e293b;
    line-height: 1.45;
    font-size: 8.8pt;
  }
  .header {
    border-bottom: 2px solid #0052cc;
    padding-bottom: 4px;
    margin-bottom: 12px;
  }
  .title {
    font-size: 15pt;
    font-weight: bold;
    color: #0f172a;
    margin-bottom: 2px;
  }
  .sub {
    font-size: 8pt;
    color: #64748b;
  }
  h2 {
    font-size: 10pt;
    color: #0052cc;
    border-bottom: 1px solid #cbd5e1;
    padding-bottom: 2px;
    margin-top: 10px;
    margin-bottom: 4px;
  }
  p {
    margin-bottom: 4px;
    text-align: justify;
  }
  ul {
    margin-top: 2px;
    margin-bottom: 4px;
    padding-left: 16px;
  }
  li {
    margin-bottom: 2px;
  }
  .table-box {
    margin-top: 4px;
    border-collapse: collapse;
    width: 100%;
  }
  .table-box td {
    padding: 3px 8px;
    border: 1px solid #cbd5e1;
    font-size: 8.5pt;
  }
  .table-box td.label {
    background-color: #f1f5f9;
    font-weight: bold;
    width: 25%;
  }
  .footer {
    margin-top: 14px;
    font-size: 7.5pt;
    color: #64748b;
    border-top: 1px solid #e2e8f0;
    padding-top: 4px;
    text-align: right;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="title">プライバシーポリシー</div>
    <div class="sub">GOEN GIRL PROJECT ｜ 個人情報保護方針</div>
  </div>

  <p>ティーズデリー（以下「当方」）は、ご縁ガールに関するお問い合わせ・導入相談等でお預かりする個人情報を、以下の方針に基づき適切に取り扱います。</p>

  <h2>1. 取得する情報</h2>
  <p>当方は、導入相談フォーム、電子メール、お電話その他のお問い合わせを通じて、次の情報を取得することがあります。</p>
  <ul>
    <li>氏名、会社名・店舗名、部署名、役職</li>
    <li>メールアドレス、電話番号、所在地</li>
    <li>店舗・拠点数、業種、お問い合わせ内容その他ご本人が任意に提供する情報</li>
  </ul>

  <h2>2. 利用目的</h2>
  <p>取得した個人情報は、次の目的の範囲で利用します。</p>
  <ul>
    <li>導入相談、お問い合わせへの回答および連絡</li>
    <li>見積り、審査、申込み、契約、請求、サービス提供その他のお取引の遂行</li>
    <li>ご縁ガールのPR動画制作サービス、キャラクターグッズおよび関連サービスの運営</li>
    <li>サービスの品質向上、トラブル対応、不正利用の防止</li>
    <li>ご本人の同意を得たうえで行う、当方のサービスに関するご案内</li>
  </ul>

  <h2>3. 第三者提供および業務委託</h2>
  <p>当方は、法令に基づく場合その他法令で認められる場合を除き、ご本人の同意なく個人情報を第三者に提供しません。なお、利用目的の達成に必要な範囲で、決済、制作、配送、システム運用その他の業務を委託することがあります。この場合、委託先を適切に選定し、必要な監督を行います。</p>

  <h2>4. 安全管理</h2>
  <p>当方は、個人情報の漏えい、滅失、毀損、不正アクセス等を防止するため、アクセス管理、取扱者の管理その他の必要かつ適切な安全管理措置を講じます。</p>

  <h2>5. 開示等のご請求</h2>
  <p>ご本人は、当方が保有するご自身の個人情報について、利用目的の通知、開示、訂正、追加、削除、利用停止または第三者提供の停止を求めることができます。ご希望の場合は、本人確認のうえ、法令に従って対応します。</p>

  <h2>6. お問い合わせ窓口</h2>
  <p>個人情報の取扱いに関するお問い合わせは、下記までご連絡ください。</p>
  <table class="table-box">
    <tr><td class="label">事業者名</td><td>ティーズデリー</td></tr>
    <tr><td class="label">代表者</td><td>菊地 孝史</td></tr>
    <tr><td class="label">電話番号</td><td>090-1056-8611</td></tr>
    <tr><td class="label">メールアドレス</td><td>goengirl.ipc@gmail.com</td></tr>
  </table>

  <h2>7. 本ポリシーの変更</h2>
  <p>当方は、法令の変更、サービス内容の変更その他必要に応じて、本ポリシーを変更することがあります。変更後の内容は、本ページに掲載した時点から適用します。</p>

  <div class="footer">
    制定日: 2026年9月16日 ｜ ティーズデリー・ご縁ガール運営事務局
  </div>
</body>
</html>
"""

doc = fitz.open()
story = fitz.Story(html=clean_html)
writer = fitz.DocumentWriter('assets/goen-girl-privacy-policy.pdf')

mediabox = fitz.paper_rect('a4')
where = mediabox + (36, 36, -36, -36)

more = 1
while more:
    device = writer.begin_page(mediabox)
    more, _ = story.place(where)
    story.draw(device, where)
    writer.end_page()

writer.close()
print("Clean privacy policy PDF created successfully!")
