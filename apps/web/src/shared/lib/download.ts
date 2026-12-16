/**
 * Blob → скачивание файла так, как этого требуют браузеры: ссылка должна быть В документе (иначе Firefox
 * не выполнит синтетический щелчок), а адрес объекта — пережить щелчок: отозванный на следующей строке,
 * он может стать недействительным раньше, чем браузер прочтёт blob. Из sarbon-frontend.
 */
export function downloadBlobAsFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
