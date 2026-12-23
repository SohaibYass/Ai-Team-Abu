function escapeHtml(text) {
  const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return text.replace(/[&<>"']/g, character => escapes[character]);
}

export function showSaraAppointments(appointments) {
  return (_request, response) => {
    const rows = appointments.calendar().map(({ service, date, time, end_time, customer_name, reminder_label }) =>
      '<tr><td>' + service + '</td><td>' + escapeHtml(customer_name) + '</td><td>' + date + '</td><td>' + time + '</td><td>' + end_time + '</td><td>' + reminder_label + '</td></tr>');
    const feedback = appointments.feedback().map(({ label, count }) => '<li>' + label + '، ' + count + '</li>');
    response.type('html').send(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>مواعيد عيادة بسمة للأسنان</title><main><h1>مواعيد عيادة بسمة للأسنان</h1>' +
      '<p>جدول مواعيد العيادة بتوقيت برلين.</p><p><a href="/api/sara/appointments">حدّث الجدول</a> | <a href="/">ارجع لسارة</a></p>' +
      (rows.length
        ? '<table><thead><tr><th>الخدمة</th><th>اسم المريض</th><th>التاريخ</th><th>من الساعة</th><th>للساعة</th><th>نتيجة التذكير</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>'
        : '<p>بعد ما في مواعيد محجوزة.</p>') +
      '<h2>رضا المتّصلين</h2>' + (feedback.length ? '<ul>' + feedback.join('') + '</ul>' : '<p>بعد ما في تقييمات.</p>') +
      '</main></html>',
    );
  };
}
