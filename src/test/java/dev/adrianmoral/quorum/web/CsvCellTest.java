package dev.adrianmoral.quorum.web;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class CsvCellTest {

    @Test
    void quotesAndEscapes() {
        assertThat(BillingController.cell("plain")).isEqualTo("\"plain\"");
        assertThat(BillingController.cell("say \"hi\", ok")).isEqualTo("\"say \"\"hi\"\", ok\"");
        assertThat(BillingController.cell(null)).isEqualTo("\"\"");
    }

    @Test
    void neutralisesSpreadsheetFormulas() {
        for (String f : new String[] {"=1+1", "+1", "-1", "@SUM(A1)", "\tx"}) {
            assertThat(BillingController.cell(f)).startsWith("\"'");
        }
    }
}
