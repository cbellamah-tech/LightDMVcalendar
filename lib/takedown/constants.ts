/** First takedown day of the season: nothing is planned before it (chris: "Starting day Monday", 2027-01-01). */
export const FIRST_DAY = "2027-01-04";
/** Bin numbers from here up were given to this season's new customers (Drive sheet "2027 Bins", 2027-01-02). */
export const NEW_BIN_FROM = 493;
/** chris: "New install bin number" for this season's new customers, "Old install bin number" for returning ones. */
export const binLabel = (bin: string) => `${(parseInt(bin, 10) || 0) >= NEW_BIN_FROM ? "New" : "Old"} install bin ${bin}`;
