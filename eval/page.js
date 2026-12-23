import * as cheerio from "cheerio";
import { decode, downloadBytes, isPdf } from "../src/download.js";
import { pdfBlocks } from "../src/pdf.js";

export async function readPage(url) {
  const { bytes, type } = await downloadBytes(url, { attempts: 1 });
  if (isPdf(bytes)) return (await pdfBlocks(bytes)).blocks.map((b) => b.text ?? b.rows.flat().join(" ")).join(" ");
  const $ = cheerio.load(decode(bytes, type));
  $("script, style").remove();
  $("p, div, li, td, th, br, h1, h2, h3, h4").after(" ");
  return $("body").text();
}
