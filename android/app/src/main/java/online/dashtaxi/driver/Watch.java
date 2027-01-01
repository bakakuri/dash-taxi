package online.dashtaxi.driver;

// რა შეიცვალა წინა შემოწმების შემდეგ. Android-ზე არ არის დამოკიდებული.
final class Watch {
    boolean ring, silence, assigned, removed, message;
    private int offer, order, messages;
    private boolean seen;

    // აპი ეკრანზეა: მძღოლი ყველაფერს თვითონ ხედავს, ამიტომ დაკეცვის შემდეგ თავიდან ვიწყებთ.
    void pause() {
        seen = false;
        offer = 0;
    }

    // 0 = არ არის შეთავაზება / შეკვეთა.
    void next(int offerId, int orderId, int count) {
        ring = offerId != 0 && offerId != offer;
        silence = offerId == 0 && offer != 0;
        assigned = seen && orderId != 0 && orderId != order;
        removed = seen && orderId == 0 && order != 0;
        message = seen && orderId != 0 && orderId == order && count > messages;
        offer = offerId;
        order = orderId;
        messages = count;
        seen = true;
    }
}
